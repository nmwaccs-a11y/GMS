import type { ErpSeedData } from './erp-seed';
import type { GoodsReceipt, JournalEntry, PurchaseInvoice, PurchaseReturn, SalesReturn, UserRole } from './erp-types';
import { computeWeightedAverageCost } from './erp-engine';
import { checkDate, factoryDate, orderProgress, purchaseAccounts, purchaseReturnCredit, receiptAmount, receiptInvoice, receiptReturns } from './procurement';
import { availableStock, isPurchasable, roundQuantity, stockAsset, validQuantity } from './item-master';
import { applyJournalDelta } from './journal-balances';
import { invoiceBalance, returnAmounts, salesAmount } from './sales';

type Field = { key: string; label: string; type?: 'number' | 'date' | 'textarea'; options?: readonly string[]; optional?: boolean; signed?: boolean; optionLabels?: Record<string, string> };
const field = (key: string, label: string, settings?: Omit<Field, 'key' | 'label'>): Field => ({ key, label, ...settings });
const date = (key: string, label: string, optional = false) => field(key, label, { type: 'date', optional });
const amount = (key: string, label: string) => field(key, label, { type: 'number' });
const note = (key: string, label: string, optional = true) => field(key, label, { type: 'textarea', optional });
const transport = [field('vehicleNumber', 'Vehicle number', { optional: true }), field('driverName', 'Driver name', { optional: true })];
const method = field('method', 'Payment method', { options: ['Cash', 'Bank Transfer', 'Cheque'] });

const definitions = {
  items: ['catalog item', [field('name', 'Item name'), field('category', 'Category'), amount('reorderLevel', 'Reorder level'),
    field('status', 'Status', { options: ['active', 'inactive', 'draft'] }), note('specNote', 'Specification')]],
  boms: ['recipe details', [note('notes', 'Recipe notes')]],
  suppliers: ['supplier', [field('name', 'Supplier name'), field('city', 'City'), field('specialty', 'Materials'), field('phone', 'Phone'), amount('paymentTermsDays', 'Payment terms in days')]],
  dealers: ['customer', [field('name', 'Customer name'), field('city', 'City'), field('territory', 'Territory'), field('phone', 'Phone'), amount('creditLimit', 'Credit limit')]],
  purchaseOrders: ['purchase order', [date('expectedDate', 'Expected delivery'), amount('orderedQty', 'Ordered quantity'), amount('unitPrice', 'Unit price')]],
  goodsReceipts: ['material receipt', [...transport, note('notes', 'Receipt notes')]],
  purchaseInvoices: ['supplier invoice', [field('supplierReference', 'Supplier invoice reference', { optional: true }), date('dueDate', 'Payment due date'), ...transport, note('notes', 'Invoice notes')]],
  salesReturns: ['sales return line', [note('reason', 'Return reason', false)]],
  purchaseReturns: ['purchase return line', [note('reason', 'Return reason', false)]],
  dispatches: ['dispatch', [...transport, field('biltyNumber', 'Transport receipt number', { optional: true })]],
  customerReceipts: ['customer payment', [amount('amount', 'Amount'), method, field('reference', 'Payment reference', { optional: true })]],
  expenses: ['expense', [date('date', 'Expense date'), field('category', 'Category', { options: [
    'Factory Electricity (WAPDA)', 'Generator Diesel', 'Factory Rent', 'Admin Salaries', 'Freight & Delivery', 'Repairs & Maintenance',
  ] }), amount('amount', 'Amount'), note('description', 'Description', false)]],
  payments: ['payment voucher', [field('reconciled', 'Reconciliation status', { options: ['true', 'false'] })]],
  stockMovements: ['stock adjustment', [field('direction', 'Adjustment direction', { options: ['in', 'out'] }), amount('quantity', 'Quantity'), note('notes', 'Reason', false)]],
  productionRuns: ['posted batch details', [note('notes', 'Batch notes')]],
  employees: ['employee', [field('name', 'Employee name'), field('designation', 'Designation'), field('phone', 'Phone', { optional: true })]],
  leaveRequests: ['leave request', [date('fromDate', 'First day'), date('toDate', 'Last day'), note('reason', 'Reason', false)]],
  thekaLines: ['piecework pay adjustment', [field('adjustments', 'Bonus or deduction', { type: 'number', signed: true })]],
  thekaExceptions: ['payroll exception', [note('description', 'Description', false)]],
  accounts: ['account', [field('name', 'Account name')]],
} as const satisfies Record<string, readonly [string, Field[]]>;

export type EditableCollection = keyof typeof definitions;
type Value = string | number | boolean;
type Values = Record<string, Value>;
export type ReceiptLineChange = { receiptId: string; quantity: number; rate: number; costs: number; gross?: number; tare?: number };
export type EntryEdit = { collection: EditableCollection; id: string; values: Record<string, string>; reason: string; receiptLines?: ReceiptLineChange[] };
export type EntryCorrection = { id: string; at: string; role: UserRole; collection: EditableCollection; recordId: string; reason: string; before: Values; after: Values };

type RecordEntry = NonNullable<ErpSeedData[EditableCollection]>[number];

function getIdentity(record: RecordEntry) {
  return 'id' in record ? record.id : record.code;
}

function rowValues(record: RecordEntry, fields: readonly Field[]): Values {
  return Object.fromEntries(fields.map(({ key }) => [key, (record as unknown as Values)[key] ?? '']));
}

export function canAccessEntryCollection(collection: EditableCollection, role: UserRole) {
  if ((collection === 'productionRuns' || collection === 'stockMovements') && role === 'dispatch_clerk') return false;
  const restricted = ['expenses', 'payments', 'accounts', 'employees', 'leaveRequests', 'thekaLines', 'thekaExceptions'].includes(collection);
  return !restricted || role === 'owner_admin' || role === 'accounts_officer';
}

export function entryEditor(data: ErpSeedData, collection: EditableCollection, id: string, role: UserRole) {
  if (!canAccessEntryCollection(collection, role)) return;
  const records: readonly RecordEntry[] = data[collection] ?? [];
  const record = records.find(entry => getIdentity(entry) === id);
  if (!record || (collection === 'stockMovements' && (!('sourceType' in record) || !['scrap_adjustment', 'quality_hold', 'quality_release'].includes(record.sourceType)))) return;
  if (collection === 'productionRuns' && (!('batchNumber' in record) || record.status !== 'posted' && record.status !== 'reversed')) return;
  if (collection === 'thekaLines' || collection === 'thekaExceptions') return;
  const [title, configured] = definitions[collection];
  let fields: readonly Field[] = configured;
  let limitation = '';
  const linkedReceipt = 'poNumber' in record && data.goodsReceipts.some(receipt => receipt.poNumber === record.poNumber);
  if (collection === 'purchaseOrders' && linkedReceipt) {
    fields = configured.filter(field => field.key !== 'unitPrice');
    limitation = 'The unit price is recorded on linked receipts. Changes to the ordered quantity must cover the amount already received.';
  }
  if (collection === 'purchaseOrders' && !linkedReceipt && 'supplierId' in record && 'itemId' in record) {
    const materials = data.items.filter(item => item.id === record.itemId || (isPurchasable(item) && item.status === 'active'));
    fields = [
      field('supplierId', 'Supplier', { options: data.suppliers.map(supplier => supplier.id),
        optionLabels: Object.fromEntries(data.suppliers.map(supplier => [supplier.id, supplier.name])) }),
      field('itemId', 'Material', { options: materials.map(item => item.id),
        optionLabels: Object.fromEntries(materials.map(item => [item.id, item.name])) }),
      date('date', 'Order date'), ...configured,
    ];
  }
  if (collection === 'items' && 'profile' in record && record.profile) {
    fields = configured.filter(field => field.key !== 'category');
  }
  if (collection === 'stockMovements' && 'sourceRef' in record) {
    const index = data.stockMovements.findIndex(move => move.id === id);
    if (record.sourceType !== 'scrap_adjustment' || linkedJournal(data, record.sourceRef) ||
      data.stockMovements.some((move, i) => move.itemId === record.itemId && (i < index || move.date > record.date))) {
      fields = configured.filter(field => field.key === 'notes');
      limitation = 'Post a new adjustment to correct stock or quality hold quantities.';
    }
  }
  if (collection === 'goodsReceipts' && 'grnNumber' in record && 'receivedQty' in record) {
    if (role !== 'dispatch_clerk' && receiptPosting(data, record)) {
      const quantityFields = record.grossWeightKg !== undefined && record.tareWeightKg !== undefined
        ? [amount('grossWeightKg', 'Gross weight (kg)'), amount('tareWeightKg', 'Empty weight (kg)')]
        : [amount('receivedQty', 'Received quantity')];
      fields = [...quantityFields, amount('landedCost', 'Receiving costs'),
        ...(!receiptOrder(data, record) ? [amount('unitPrice', 'Unit price')] : []), ...configured];
    } else {
      limitation = 'Stock has moved, or a supplier invoice or return is linked. Receipt details can still be corrected here.';
    }
  }
  if (collection === 'customerReceipts' || collection === 'expenses') {
    const reference = 'receiptNumber' in record ? record.receiptNumber : 'voucherNo' in record ? record.voucherNo : '';
    const journal = linkedJournal(data, reference);
    if (!journal || !('amount' in record) || !simpleJournal(journal, record.amount) ||
        (collection === 'customerReceipts' && 'receiptNumber' in record && !record.manualInvoice &&
          !data.salesInvoices.some(invoice => invoice.invoiceNumber === record.invoiceNumber && invoice.dealerId === record.dealerId &&
            invoice.status === 'posted' && invoice.paidAmount >= record.amount))) {
      fields = configured.filter(field => field.key !== 'amount' && field.key !== 'method');
      limitation = 'This older record has no matching posting for correcting its amount here.';
    }
  }
  if (collection === 'productionRuns') limitation = 'Reverse the batch and post a replacement to correct quantities.';
  if (collection === 'purchaseInvoices') limitation = 'Use a line pencil to correct eligible amounts. Each line shows any limits on editing.';
  if (collection === 'purchaseReturns' || collection === 'salesReturns') {
    limitation = 'This form corrects document details. Posted quantities and amounts are linked to stock or balances.';
  }
  if ((collection === 'salesReturns' || collection === 'purchaseReturns') && returnPosting(data, collection, id)) {
    fields = [amount('quantity', 'Returned quantity'), ...fields];
    if ('manual' in record && record.manual) fields = [...fields, amount('returnRate', 'Credit rate per fan')];
    limitation = '';
  }
  const values = rowValues(record, fields);
  if ('returnRate' in values && 'manual' in record && record.manual) values.returnRate = record.manual.rate;
  return { title, fields, limitation, values };
}

function linkedJournal(data: ErpSeedData, reference: string) {
  const entries = data.journalEntries.filter(entry => entry.sourceRef === reference);
  return entries.length === 1 ? entries[0] : undefined;
}

function simpleJournal(entry: JournalEntry, amount: number) {
  return amount > 0 && entry.lines.length === 2 && entry.lines.filter(line => line.debit === amount && line.credit === 0).length === 1 &&
    entry.lines.filter(line => line.credit === amount && line.debit === 0).length === 1;
}

function receiptOrder(data: ErpSeedData, receipt: GoodsReceipt) {
  return data.purchaseOrders.find(order => order.poNumber === receipt.poNumber && order.supplierId === receipt.supplierId && order.itemId === receipt.itemId);
}

function receiptPosting(data: ErpSeedData, receipt: GoodsReceipt, invoiceId?: string) {
  if (receipt.status !== 'posted' || data.purchaseReturns?.some(entry => entry.receiptId === receipt.id) ||
      data.purchaseInvoices.some(invoice => invoice.id !== invoiceId && (invoice.receiptNumbers ?? [invoice.grnNumber]).includes(receipt.grnNumber))) return;
  const movement = data.stockMovements.find(move => move.itemId === receipt.itemId);
  if (!movement || movement.sourceType !== 'goods_receipt' || movement.sourceRef !== receipt.grnNumber ||
      movement.direction !== 'in' || movement.quantity !== receipt.receivedQty ||
      data.stockMovements.some(move => move.itemId === receipt.itemId && move.date > receipt.date)) return;
  const journal = linkedJournal(data, receipt.grnNumber);
  const item = data.items.find(item => item.id === receipt.itemId);
  if (journal?.category !== 'purchasing' || !simpleJournal(journal, movement.totalValue) ||
      !journal.lines.some(line => item && line.accountCode === stockAsset(item).accountCode && line.debit === movement.totalValue) ||
      !journal.lines.some(line => line.accountCode === purchaseAccounts.accrual.accountCode && line.credit === movement.totalValue) ||
      !item || item.onHand < receipt.receivedQty) return;
  return { movement, journal, item };
}

function invoicePosting(data: ErpSeedData, invoice: PurchaseInvoice) {
  const references = new Set(invoice.receiptNumbers ?? [invoice.grnNumber]);
  const receipts = data.goodsReceipts.filter(receipt => references.has(receipt.grnNumber) && receipt.supplierId === invoice.supplierId);
  const journal = linkedJournal(data, invoice.invoiceNumber);
  if (invoice.matchStatus !== 'matched' || !journal || journal.category !== 'purchasing' || !simpleJournal(journal, invoice.totalAmount) ||
      !journal.lines.some(line => line.accountCode === purchaseAccounts.accrual.accountCode && line.debit === invoice.totalAmount) ||
      !journal.lines.some(line => line.accountCode === purchaseAccounts.payable.accountCode && line.credit === invoice.totalAmount) ||
      !receipts.length || receipts.length !== references.size ||
      data.purchaseReturns?.some(line => line.invoiceId === invoice.id || receipts.some(receipt => receipt.id === line.receiptId)) ||
      salesAmount(receipts.reduce((sum, receipt) => sum + receiptAmount(receipt), 0)) !== invoice.totalAmount) return;
  return { receipts, journal };
}

export function purchaseReceiptLinePermissions(data: ErpSeedData, receipt: GoodsReceipt, role: UserRole, invoice?: PurchaseInvoice) {
  const allowed = role !== 'dispatch_clerk' && (!invoice || ((role === 'owner_admin' || role === 'accounts_officer') &&
    !!invoicePosting(data, invoice)?.receipts.some(entry => entry.id === receipt.id))) && !!receiptPosting(data, receipt, invoice?.id);
  return { quantity: allowed, rate: allowed && !receiptOrder(data, receipt) };
}

function replace<T>(entries: T[], match: (record: T) => boolean, patch: Partial<T>): T[] {
  return entries.map(record => match(record) ? { ...record, ...patch } : record);
}

function correctReceiptLine(data: ErpSeedData, receipt: GoodsReceipt, change: ReceiptLineChange, role: UserRole, invoice?: PurchaseInvoice): ErpSeedData {
  const permissions = invoice ? { quantity: true, rate: !receiptOrder(data, receipt) } : purchaseReceiptLinePermissions(data, receipt, role);
  const { quantity, rate, costs, gross, tare } = change;
  if (quantity === receipt.receivedQty && rate === receipt.unitPrice && costs === receipt.landedCost &&
      gross === receipt.grossWeightKg && tare === receipt.tareWeightKg) return data;
  const posting = permissions.quantity && receiptPosting(data, receipt, invoice?.id);
  if (!posting || (!permissions.rate && rate !== receipt.unitPrice)) throw new Error('This receipt line has linked stock or order activity that locks the correction.');
  const { item, journal, movement } = posting;
  if (quantity <= 0 || !validQuantity(quantity, item.baseUnit)) throw new Error('Enter a valid positive receipt quantity.');
  if (!Number.isFinite(rate) || rate <= 0 || rate !== salesAmount(rate) || !Number.isFinite(costs) || costs < 0 || costs !== salesAmount(costs)) {
    throw new Error('Enter a valid receipt rate and receiving costs.');
  }
  const weighed = receipt.grossWeightKg !== undefined && receipt.tareWeightKg !== undefined;
  if (weighed && (gross === undefined || tare === undefined || !Number.isFinite(gross) || !Number.isFinite(tare) ||
      !validQuantity(gross, 'kg') || !validQuantity(tare, 'kg') || roundQuantity(gross - tare, 'kg') !== quantity)) {
    throw new Error('The net weight must match the gross and empty-container weights.');
  }
  const order = receiptOrder(data, receipt);
  if (order && quantity > roundQuantity(orderProgress(data, order).remaining + receipt.receivedQty, item.baseUnit)) {
    throw new Error('The corrected delivery exceeds the remaining purchase order quantity.');
  }
  const existingQty = roundQuantity(item.onHand - receipt.receivedQty, item.baseUnit);
  const existingWac = movement.averageCostBefore ?? (existingQty > 0
    ? Math.max(0, salesAmount((item.onHand * item.weightedAvgCost - movement.totalValue) / existingQty)) : movement.unitCost);
  const costing = computeWeightedAverageCost({ existingQty, existingWac, receivedQty: quantity, unitPrice: rate, landedCost: costs });
  if (!Number.isFinite(costing.receiptTotalValue)) throw new Error('The receipt total is too large.');
  const lines = journal.lines.map(line => ({ ...line, debit: line.debit ? costing.receiptTotalValue : 0, credit: line.credit ? costing.receiptTotalValue : 0 }));
  const next = { ...data,
    goodsReceipts: replace(data.goodsReceipts, row => row.id === receipt.id, { receivedQty: quantity, unitPrice: rate, landedCost: costs,
      grossWeightKg: weighed ? gross : receipt.grossWeightKg, tareWeightKg: weighed ? tare : receipt.tareWeightKg,
      measuredNetWeightKg: item.baseUnit === 'kg' ? quantity : undefined }),
    items: replace(data.items, row => row.id === item.id, { onHand: costing.newQty, weightedAvgCost: costing.newWac }),
    stockMovements: replace(data.stockMovements, row => row.id === movement.id, {
      quantity, unitCost: costing.effectiveReceiptUnitCost, totalValue: costing.receiptTotalValue, averageCostBefore: existingWac,
    }),
    journalEntries: replace(data.journalEntries, row => row.id === journal.id, { lines }),
    accounts: applyJournalDelta(data.accounts, journal.lines, lines),
  };
  return order ? { ...next, purchaseOrders: replace(data.purchaseOrders, row => row.id === order.id, {
    status: orderProgress(next, order).remaining === 0 ? 'received' : 'partially_received',
  }) } : next;
}

function correctInvoiceLines(data: ErpSeedData, invoice: PurchaseInvoice, changes: ReceiptLineChange[], role: UserRole) {
  const posting = invoicePosting(data, invoice);
  if ((role !== 'owner_admin' && role !== 'accounts_officer') || !posting || new Set(changes.map(line => line.receiptId)).size !== changes.length) throw new Error('The linked invoice postings cannot be corrected.');
  const updated = changes.reduce((current, change) => {
    const receipt = posting.receipts.find(row => row.id === change.receiptId);
    if (!receipt) throw new Error('The changed receipt must belong to this invoice.');
    return correctReceiptLine(current, receipt, change, role, invoice);
  }, data);
  const changedReceipts = updated.goodsReceipts.filter(receipt => posting.receipts.some(row => row.id === receipt.id));
  const totalAmount = salesAmount(changedReceipts.reduce((total, receipt) => total + receiptAmount(receipt), 0));
  const landedCost = salesAmount(changedReceipts.reduce((total, receipt) => total + receipt.landedCost, 0));
  if (totalAmount < invoice.paidAmount) throw new Error('The invoice total cannot be less than payments already recorded.');
  const delta = salesAmount(totalAmount - invoice.totalAmount);
  const lines = posting.journal.lines.map(line => ({ ...line, debit: line.debit ? totalAmount : 0, credit: line.credit ? totalAmount : 0 }));
  return { ...updated,
    purchaseInvoices: replace(updated.purchaseInvoices, row => row.id === invoice.id, {
      totalAmount, landedCost, subtotal: salesAmount(totalAmount - landedCost),
      status: invoice.paidAmount >= totalAmount ? 'paid' : invoice.paidAmount > 0 ? 'partial' : 'unpaid',
    }),
    suppliers: updated.suppliers.map(row => row.id === invoice.supplierId ? { ...row, payableBalance: salesAmount(row.payableBalance + delta) } : row),
    journalEntries: replace(updated.journalEntries, row => row.id === posting.journal.id, { lines }),
    accounts: applyJournalDelta(updated.accounts, posting.journal.lines, lines),
  };
}

function returnPosting(data: ErpSeedData, collection: 'salesReturns' | 'purchaseReturns', id: string) {
  const entries = data[collection] ?? [];
  const source = entries.find(row => row.id === id);
  if (!source) return;
  const sourceType = collection === 'salesReturns' ? 'sales_return' : 'purchase_return';
  const movement = data.stockMovements.find(move => move.sourceType === sourceType && move.sourceRef === source.number &&
    (move.id === 'mv-' + source.id || (collection === 'purchaseReturns' && entries.filter(row => row.number === source.number).length === 1)));
  if (!movement || movement.quantity !== source.quantity) return;
  if (data.stockMovements.find(move => move.itemId === movement.itemId) !== movement ||
      data.stockMovements.some(move => move.itemId === movement.itemId && move.date > source.date)) return;
  const item = data.items.find(row => row.id === movement.itemId);
  const journal = linkedJournal(data, source.number);
  if (collection === 'salesReturns' && (!journal || ['4010', '1100', '1230', '5010'].some(code =>
    journal.lines.filter(line => line.accountCode === code).length !== 1))) return;
  if (!item || !journal || (movement.direction === 'in' && item.onHand < movement.quantity)) return;
  if ('receiptId' in source && source.receiptId) {
    const receipt = data.goodsReceipts.find(row => row.id === source.receiptId);
    if (!receipt || receiptInvoice(data, receipt)?.id !== source.invoiceId) return;
  }
  return { source, movement, journal, item };
}

function correctSalesReturn(data: ErpSeedData, source: SalesReturn, quantity: number, reason: string, rate?: number): ErpSeedData {
  const posting = returnPosting(data, 'salesReturns', source.id);
  if (!posting || !Number.isSafeInteger(quantity) || quantity <= 0) throw new Error('Enter a positive whole quantity for this return.');
  const { movement, journal, item } = posting;
  const invoice = data.salesInvoices.find(entry => entry.id === source.invoiceId);
  const dealerId = source.manual?.partyId ?? invoice?.dealerId;
  if (!dealerId) throw new Error('The original customer could not be found.');
  const manual = source.manual && { ...source.manual, rate: rate ?? source.manual.rate };
  let credit = 0;
  let recoveredCost = 0;
  if (manual) {
    if (!Number.isFinite(manual.rate) || manual.rate <= 0 || salesAmount(manual.rate) !== manual.rate) throw new Error('Enter a valid credit rate.');
    credit = salesAmount(manual.rate * quantity);
    recoveredCost = salesAmount(source.recoveredCost / source.quantity * quantity);
  } else if (invoice && source.lineIndex !== undefined && invoice.lines[source.lineIndex]) {
    const base = { ...data, salesReturns: data.salesReturns?.filter(line => line.id !== source.id) };
    const amounts = returnAmounts(base, invoice, source.lineIndex, quantity);
    if (quantity > amounts.remaining) throw new Error('The quantity exceeds the fans still eligible for return.');
    ({ credit, recoveredCost } = amounts);
  } else {
    throw new Error('The original invoice line could not be found.');
  }
  if (!Number.isFinite(credit) || !Number.isFinite(recoveredCost) || credit < 0 || recoveredCost < 0) throw new Error('The corrected return amount is invalid.');
  const creditDelta = salesAmount(credit - source.credit);
  const costDelta = salesAmount(recoveredCost - source.recoveredCost);
  const oldOnHand = salesAmount(item.onHand - source.quantity);
  const previousCost = movement.averageCostBefore ?? (oldOnHand > 0
    ? Math.max(0, salesAmount((item.onHand * item.weightedAvgCost - movement.totalValue) / oldOnHand)) : movement.unitCost);
  const costing = computeWeightedAverageCost({ existingQty: oldOnHand, existingWac: previousCost, receivedQty: quantity, unitPrice: recoveredCost / quantity });
  const lines = journal.lines.map(line => {
    if (line.accountCode === '4010') return { ...line, debit: salesAmount(line.debit + creditDelta) };
    if (line.accountCode === '1100') return { ...line, credit: salesAmount(line.credit + creditDelta) };
    if (line.accountCode === '1230') return { ...line, debit: salesAmount(line.debit + costDelta) };
    if (line.accountCode === '5010') return { ...line, credit: salesAmount(line.credit + costDelta) };
    return line;
  });
  if (lines.some(line => line.debit < 0 || line.credit < 0)) throw new Error('The original return posting does not match this correction.');
  const values = { quantity, reason, credit, recoveredCost };
  const corrected: SalesReturn = source.manual && manual ? { ...source, ...values, manual } : { ...source, ...values };
  return { ...data,
    salesReturns: data.salesReturns?.map(line => line.id === source.id ? corrected : line),
    items: data.items.map(row => row.id === item.id ? { ...row, onHand: costing.newQty, weightedAvgCost: costing.newWac } : row),
    dealers: data.dealers.map(row => row.id === dealerId ? { ...row, outstandingBalance: salesAmount(row.outstandingBalance - creditDelta) } : row),
    stockMovements: data.stockMovements.map(row => row.id === movement.id ? {
      ...row, quantity, unitCost: recoveredCost / quantity, totalValue: recoveredCost, averageCostBefore: previousCost,
      notes: (manual?.reference ?? invoice?.invoiceNumber) + ' · ' + reason,
    } : row),
    journalEntries: data.journalEntries.map(row => row.id === journal.id ? { ...row, lines } : row),
    accounts: applyJournalDelta(data.accounts, journal.lines, lines),
  };
}

function correctPurchaseReturn(data: ErpSeedData, id: string, quantity: number, reason: string, rate?: number): ErpSeedData {
  const posting = returnPosting(data, 'purchaseReturns', id);
  if (!posting) throw new Error('The linked return posting is unavailable to correct.');
  const { movement, journal, item } = posting;
  const source = posting.source as PurchaseReturn;
  const receipt = data.goodsReceipts.find(row => row.id === source.receiptId);
  const supplierId = source.manual?.partyId ?? receipt?.supplierId;
  if (!supplierId) throw new Error('The original supplier could not be found.');
  const stockBefore = roundQuantity(item.onHand + source.quantity, item.baseUnit);
  if (quantity <= 0 || quantity > availableStock(item) + source.quantity || !validQuantity(quantity, item.baseUnit)) {
    throw new Error('Enter a valid quantity within the stock available for this return.');
  }
  const manual = source.manual && { ...source.manual, rate: rate ?? source.manual.rate };
  if (manual && (!Number.isFinite(manual.rate) || manual.rate <= 0 || salesAmount(manual.rate) !== manual.rate)) {
    throw new Error('Enter a valid debit rate.');
  }
  const prior = receipt && receiptReturns({ ...data, purchaseReturns: data.purchaseReturns?.filter(row => row.id !== id) }, receipt);
  if (receipt && prior && quantity > roundQuantity(receipt.receivedQty - prior.quantity, item.baseUnit)) throw new Error('The return exceeds the remaining receipt quantity.');
  const credit = manual ? salesAmount(manual.rate * quantity) : receipt && prior ? purchaseReturnCredit(receipt, prior, quantity) : NaN;
  const value = salesAmount(movement.unitCost * quantity);
  if (!Number.isFinite(credit) || credit < 0 || !Number.isFinite(value)) throw new Error('The corrected return amount is invalid.');
  const creditDelta = salesAmount(credit - source.credit);
  const valueDelta = salesAmount(value - movement.totalValue);
  const liability = manual || source.invoiceId ? purchaseAccounts.payable : purchaseAccounts.accrual;
  if (!journal.lines.some(line => line.accountCode === liability.accountCode) ||
      !journal.lines.some(line => line.accountCode === purchaseAccounts.inventory.accountCode)) throw new Error('The original return journal is incomplete.');
  const varianceLine = journal.lines.find(line => line.accountCode === purchaseAccounts.variance.accountCode);
  const variance = salesAmount((varianceLine?.debit ?? 0) - (varianceLine?.credit ?? 0) + valueDelta - creditDelta);
  const lines = journal.lines.filter(line => line.accountCode !== purchaseAccounts.variance.accountCode).map(line => {
    if (line.accountCode === liability.accountCode) return { ...line, debit: salesAmount(line.debit + creditDelta) };
    if (line.accountCode === purchaseAccounts.inventory.accountCode) return { ...line, credit: salesAmount(line.credit + valueDelta) };
    return line;
  });
  if (variance) lines.push({ ...purchaseAccounts.variance, debit: Math.max(0, variance), credit: Math.max(0, -variance) });
  if (lines.some(line => line.debit < 0 || line.credit < 0)) throw new Error('The original return posting does not match this correction.');
  const accounts = variance && !data.accounts.some(account => account.code === purchaseAccounts.variance.accountCode)
    ? [...data.accounts, { code: purchaseAccounts.variance.accountCode, name: purchaseAccounts.variance.accountName, type: 'COGS' as const, balance: 0 }]
    : data.accounts;
  const patch = { quantity, credit, reason };
  const corrected: PurchaseReturn = source.manual && manual ? { ...source, ...patch, manual } : { ...source, ...patch };
  const updated = { ...data,
    purchaseReturns: data.purchaseReturns?.map(row => row.id === id ? corrected : row),
    items: replace(data.items, row => row.id === item.id, { onHand: roundQuantity(stockBefore - quantity, item.baseUnit) }),
    suppliers: replace(data.suppliers, row => row.id === supplierId && liability === purchaseAccounts.payable,
      { payableBalance: salesAmount((data.suppliers.find(row => row.id === supplierId)?.payableBalance ?? 0) - creditDelta) }),
    stockMovements: replace(data.stockMovements, row => row.id === movement.id,
      { quantity, totalValue: value, notes: (manual?.reference ?? receipt?.grnNumber) + ' · ' + reason }),
    journalEntries: replace(data.journalEntries, row => row.id === journal.id, { lines }),
    accounts: applyJournalDelta(accounts, journal.lines, lines),
  };
  const order = receipt && receiptOrder(data, receipt);
  if (!order) return updated;
  const progress = orderProgress(updated, order);
  return { ...updated, purchaseOrders: replace(data.purchaseOrders, row => row.id === order.id, {
    status: progress.remaining === 0 ? 'received' : progress.netReceived > 0 ? 'partially_received' : 'open',
  }) };
}

export function applyEntryEdit(data: ErpSeedData, edit: EntryEdit, actor: Pick<EntryCorrection, 'id' | 'at' | 'role'>): ErpSeedData {
  const { collection, id } = edit;
  const editor = entryEditor(data, collection, id, actor.role);
  if (!editor) throw new Error('This entry is unavailable to edit.');
  const reason = edit.reason.trim();
  if (!reason) throw new Error('Enter a reason for the correction.');
  const after: Values = {};
  for (const field of editor.fields) {
    const value = edit.values[field.key]?.trim();
    if (value === undefined) throw new Error('Reload the editor before saving.');
    if (!value && !field.optional) throw new Error('Enter ' + field.label.toLowerCase() + '.');
    if (field.options && !field.options.includes(value)) throw new Error('Choose a valid ' + field.label.toLowerCase() + '.');
    if (field.type === 'date' && value) checkDate(value);
    if (field.type === 'number') {
      const number = Number(value);
      if (!Number.isFinite(number) || (!field.signed && number < 0) || salesAmount(number) !== number) throw new Error('Enter a valid ' + field.label.toLowerCase() + '.');
      after[field.key] = number;
    } else after[field.key] = field.key === 'reconciled' ? value === 'true' : value;
  }
  const before = editor.values;
  if (!edit.receiptLines?.length && Object.keys(after).every(key => after[key] === before[key])) return data;
  const byId = (entry: { id: string }) => entry.id === id;
  const records: readonly RecordEntry[] = data[collection] ?? [];
  let next: ErpSeedData = { ...data, [collection]: records.map(record => getIdentity(record) === id ? { ...record, ...after } : record) };
  if (collection === 'suppliers' && !Number.isSafeInteger(after.paymentTermsDays)) throw new Error('Enter a whole number of days.');
  if (collection === 'purchaseOrders') {
    const order = data.purchaseOrders.find(byId)!;
    const item = data.items.find(entry => entry.id === (after.itemId ?? order.itemId));
    const quantity = Number(after.orderedQty);
    if (String(after.expectedDate) < String(after.date ?? order.date)) throw new Error('Expected delivery cannot precede the order date.');
    if (quantity <= 0 || (!item || !validQuantity(quantity, item.baseUnit)) ||
        quantity < orderProgress(data, order).netReceived || Number(after.unitPrice ?? order.unitPrice) < 0) {
      throw new Error('Enter a valid quantity and price. The quantity must cover stock already received.');
    }
    const received = orderProgress(data, order).netReceived;
    next.purchaseOrders = replace(next.purchaseOrders, byId, { status: received >= quantity ? 'received' : received > 0 ? 'partially_received' : 'open' });
  }
  if (collection === 'salesReturns' || collection === 'purchaseReturns') {
    if ((after.quantity !== undefined && after.quantity !== before.quantity) || after.returnRate !== before.returnRate) {
      next = collection === 'salesReturns'
        ? correctSalesReturn(data, data.salesReturns!.find(byId)!, Number(after.quantity), String(after.reason), after.returnRate === undefined ? undefined : Number(after.returnRate))
        : correctPurchaseReturn(data, id, Number(after.quantity), String(after.reason), after.returnRate === undefined ? undefined : Number(after.returnRate));
      const corrected = next[collection]?.find(row => row.id === id);
      if (corrected) {
        const previous = data[collection]?.find(row => row.id === id);
        before.credit = previous?.credit ?? 0;
        after.credit = corrected.credit;
      }
    } else {
      next.stockMovements = replace(data.stockMovements, row => row.id === 'mv-' + id, {
        notes: data.stockMovements.find(row => row.id === 'mv-' + id)?.notes.replace(/ · [\s\S]*$/, ' · ' + after.reason),
      });
    }
  }
  if (collection === 'purchaseInvoices') {
    const invoice = data.purchaseInvoices.find(byId)!;
    if (String(after.dueDate) < invoice.date) throw new Error('The due date cannot precede the invoice date.');
    const reference = String(after.supplierReference).toLowerCase();
    if (reference && reference !== invoice.supplierReference?.toLowerCase() &&
        data.purchaseInvoices.some(entry => entry.id !== id && entry.supplierId === invoice.supplierId &&
          [entry.invoiceNumber, entry.supplierReference].some(value => value?.trim().toLowerCase() === reference))) {
      throw new Error('This supplier invoice number is already recorded.');
    }
  }
  if (collection === 'purchaseInvoices' && edit.receiptLines?.length) {
    const invoice = data.purchaseInvoices.find(byId)!;
    next = correctInvoiceLines(next, invoice, edit.receiptLines, actor.role);
    const invoiceTotal = next.purchaseInvoices.find(byId)!.totalAmount;
    before.totalAmount = invoice.totalAmount;
    after.totalAmount = invoiceTotal;
    const summarize = (source: ErpSeedData) => edit.receiptLines!.map(change => {
      const receipt = source.goodsReceipts.find(row => row.id === change.receiptId)!;
      return receipt.grnNumber + ' · ' + receipt.receivedQty + ' × PKR ' + receipt.unitPrice + ' + PKR ' + receipt.landedCost;
    }).join(' · ');
    before.receiptLines = summarize(data);
    after.receiptLines = summarize(next);
  }
  if (collection === 'leaveRequests' && String(after.toDate) < String(after.fromDate)) throw new Error('The last day cannot precede the first day.');
  if (collection === 'goodsReceipts') {
    const receipt = data.goodsReceipts.find(byId)!;
    const references = data.goodsReceipts.filter(entry => entry.id === id || (receipt.deliveryId && entry.deliveryId === receipt.deliveryId))
      .map(entry => entry.grnNumber);
    const details = { notes: String(after.notes), vehicleNumber: String(after.vehicleNumber), driverName: String(after.driverName) };
    next.goodsReceipts = replace(next.goodsReceipts, entry => references.includes(entry.grnNumber), details);
    next.purchaseInvoices = replace(data.purchaseInvoices, invoice => (invoice.receiptNumbers ?? [invoice.grnNumber])
      .every(number => references.includes(number)), details);

    if (after.landedCost !== undefined) {
      const gross = after.grossWeightKg === undefined ? receipt.grossWeightKg : Number(after.grossWeightKg);
      const tare = after.tareWeightKg === undefined ? receipt.tareWeightKg : Number(after.tareWeightKg);
      next = correctReceiptLine(next, receipt, {
        receiptId: receipt.id, quantity: after.receivedQty === undefined ? roundQuantity(Number(gross) - Number(tare), 'kg') : Number(after.receivedQty),
        rate: Number(after.unitPrice ?? receipt.unitPrice), costs: Number(after.landedCost), gross, tare,
      }, actor.role);
    }
  }
  if (collection === 'dispatches') {
    const dispatch = data.dispatches.find(byId)!;
    if (dispatch.status !== 'ready_to_ship' && dispatch.vehicleNumber && !after.vehicleNumber) throw new Error('Keep a vehicle number on a shipment that has left the factory.');
    if (dispatch.status !== 'ready_to_ship' && dispatch.biltyNumber && !after.biltyNumber) throw new Error('Keep the transport receipt number on a dispatched shipment.');
    next.salesInvoices = replace(data.salesInvoices, invoice => invoice.invoiceNumber === dispatch.invoiceNumber,
      { vehicleNumber: String(after.vehicleNumber), driverName: String(after.driverName) });
  }
  if (collection === 'expenses') {
    const expense = data.expenses.find(byId)!;
    const journal = linkedJournal(data, expense.voucherNo);
    if (after.amount !== undefined && Number(after.amount) <= 0) throw new Error('Enter a positive expense amount.');
    if (String(after.date) > factoryDate()) throw new Error('The expense date cannot be in the future.');
    if (journal) next.journalEntries = replace(data.journalEntries, entry => entry.id === journal.id, {
      date: String(after.date), description: after.category + ' — ' + after.description,
      lines: journal.lines.map(line => ({
        ...line, accountName: line.accountCode === '6010' ? String(after.category) : line.accountName,
        debit: line.debit && after.amount !== undefined ? Number(after.amount) : line.debit,
        credit: line.credit && after.amount !== undefined ? Number(after.amount) : line.credit,
      })),
    });
  }
  if (collection === 'customerReceipts' && after.amount !== undefined) {
    const receipt = data.customerReceipts.find(byId)!;
    const invoice = receipt.manualInvoice ? undefined : data.salesInvoices.find(invoice =>
      invoice.invoiceNumber === receipt.invoiceNumber && invoice.dealerId === receipt.dealerId);
    const delta = salesAmount(Number(after.amount) - receipt.amount);
    if (Number(after.amount) <= 0) throw new Error('Enter a positive payment amount.');
    if (invoice && delta > 0 && delta > invoiceBalance(data, invoice)) throw new Error('Enter a payment within the invoice balance.');
    const dealer = data.dealers.find(dealer => dealer.id === receipt.dealerId);
    if (invoice) next.salesInvoices = replace(data.salesInvoices, entry => entry.id === invoice.id, { paidAmount: salesAmount(invoice.paidAmount + delta) });
    if (dealer && delta) next.dealers = replace(data.dealers, entry => entry.id === dealer.id, {
      outstandingBalance: salesAmount(dealer.outstandingBalance - delta),
      ...(invoice && invoice.dueDate < factoryDate() && { overdueAmount: Math.max(0, salesAmount(dealer.overdueAmount - delta)) }),
    });
    const journal = linkedJournal(data, receipt.receiptNumber)!;
    const cash = after.method === 'Cash';
    next.journalEntries = replace(data.journalEntries, entry => entry.id === journal.id, {
      description: 'Customer receipt from ' + (dealer?.name ?? 'Dealer') + ' (' + after.method + ')' +
        (receipt.manualInvoice ? ' · Older invoice ' + receipt.invoiceNumber : ''),
      lines: journal.lines.map(line => line.debit ? { ...line, debit: Number(after.amount), accountCode: cash ? '1010' : '1020',
        accountName: data.accounts.find(account => account.code === (cash ? '1010' : '1020'))?.name ?? line.accountName }
        : { ...line, credit: Number(after.amount) }),
    });
  }
  if (collection === 'stockMovements' && after.quantity !== undefined) {
    const previous = data.stockMovements.find(byId)!;
    const item = data.items.find(item => item.id === previous.itemId);
    if (!item || Number(after.quantity) <= 0 || !validQuantity(Number(after.quantity), item.baseUnit)) throw new Error('Enter a valid positive quantity.');
    const oldDelta = previous.direction === 'in' ? previous.quantity : -previous.quantity;
    const newDelta = after.direction === 'in' ? Number(after.quantity) : -Number(after.quantity);
    const onHand = roundQuantity(item.onHand - oldDelta + newDelta, item.baseUnit);
    if (onHand < (item.heldQty ?? 0) || roundQuantity(item.onHand - oldDelta, item.baseUnit) < 0) throw new Error('This correction would take stock below zero. Record a new adjustment instead.');
    next.items = replace(data.items, entry => entry.id === item.id, { onHand });
    next.stockMovements = replace(next.stockMovements, byId, { totalValue: Math.round(Number(after.quantity) * previous.unitCost) });
  }
  if (collection === 'accounts') {
    next.journalEntries = data.journalEntries.map(entry => ({
      ...entry, lines: replace(entry.lines, line => line.accountCode === id, { accountName: String(after.name) }),
    }));
  }
  if (collection === 'expenses' || collection === 'customerReceipts') {
    const source = collection === 'expenses' ? data.expenses.find(byId)!.voucherNo : data.customerReceipts.find(byId)!.receiptNumber;
    const journal = linkedJournal(data, source);
    const updated = linkedJournal(next, source);
    if (journal && updated) next.accounts = applyJournalDelta(data.accounts, journal.lines, updated.lines);
  }
  return { ...next, entryCorrections: [{ ...actor, collection, recordId: id, reason, before, after }, ...(data.entryCorrections ?? [])] };
}
