import type { ErpSeedData } from './erp-seed';
import type { GoodsReceipt, PurchaseInvoice, UserRole } from './erp-types';
import { adjustReceiptCost, receiptCostTerms } from './cost-adjustments';
import { checkDate, factoryDate, orderProgress } from './procurement';
import { isPurchasable, validQuantity } from './item-master';
import { salesAmount } from './sales';
import { CUSTOMER_TYPES, PROVINCES, duplicatePartyError, formatCnic, formatNtn, partyFieldError } from './party-master';

type Field = { key: string; label: string; type?: 'number' | 'date' | 'textarea'; options?: readonly string[]; optional?: boolean; signed?: boolean; optionLabels?: Record<string, string> };
const field = (key: string, label: string, settings?: Omit<Field, 'key' | 'label'>): Field => ({ key, label, ...settings });
const date = (key: string, label: string, optional = false) => field(key, label, { type: 'date', optional });
const amount = (key: string, label: string) => field(key, label, { type: 'number' });
const note = (key: string, label: string, optional = true) => field(key, label, { type: 'textarea', optional });
const transport = [field('vehicleNumber', 'Vehicle number', { optional: true }), field('driverName', 'Driver name', { optional: true })];
const method = field('method', 'Payment method', { options: ['Cash', 'Bank Transfer', 'Cheque'] });
const contactFields = [field('contactPerson', 'Contact person', { optional: true }), field('phone', 'Phone'), field('mobile', 'Mobile / WhatsApp', { optional: true }),
  field('email', 'Email', { optional: true }), field('address', 'Address', { optional: true }), field('city', 'City'),
  field('province', 'Province', { optional: true, options: PROVINCES })];
const taxFields = [field('ntn', 'NTN', { optional: true }), field('strn', 'STRN (sales tax)', { optional: true }), field('cnic', 'CNIC', { optional: true })];
const statusField = field('status', 'Status', { optional: true, options: ['active', 'inactive'], optionLabels: { active: 'Active', inactive: 'Inactive' } });

const definitions = {
  items: ['catalog item', [field('name', 'Item name'), field('category', 'Category'), amount('reorderLevel', 'Reorder level'),
    field('status', 'Status', { options: ['active', 'inactive', 'draft'] }), note('specNote', 'Specification')]],
  boms: ['recipe details', [note('notes', 'Recipe notes')]],
  suppliers: ['supplier', [field('name', 'Supplier name'), field('specialty', 'Materials supplied', { optional: true }), ...contactFields,
    amount('paymentTermsDays', 'Payment terms in days'), ...taxFields,
    field('bankName', 'Bank name', { optional: true }), field('bankAccountTitle', 'Account title', { optional: true }), field('iban', 'IBAN', { optional: true }),
    statusField, note('notes', 'Notes')]],
  dealers: ['customer', [field('name', 'Customer name'), field('customerType', 'Customer type', { optional: true, options: Object.keys(CUSTOMER_TYPES), optionLabels: CUSTOMER_TYPES }),
    ...contactFields, field('territory', 'Territory', { optional: true }), amount('creditLimit', 'Credit limit'),
    field('paymentTermsDays', 'Payment terms in days', { type: 'number', optional: true }), ...taxFields, statusField, note('notes', 'Notes')]],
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
  // A customer paid the supplier for us: there is no cash or bank line to reconcile.
  if (collection === 'payments' && 'direct' in record && record.direct) return;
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
  if (collection === 'stockMovements') {
    fields = configured.filter(field => field.key === 'notes');
    limitation = 'Post a compensating adjustment to correct stock or quality hold quantities.';
  }
  if (collection === 'goodsReceipts') limitation = 'Use the linked supplier invoice to adjust the acquisition cost.';
  if (collection === 'customerReceipts') {
    fields = configured.filter(field => field.key === 'reference');
    limitation = 'Reverse a posted payment before recording corrected cash or allocation.';
  }
  if (collection === 'expenses') {
    fields = configured.filter(field => field.key === 'description');
    limitation = 'Correct posted cash amounts through the cashbook.';
  }
  if (collection === 'productionRuns') limitation = 'Reverse the batch and post a replacement to correct quantities.';
  if (collection === 'purchaseInvoices') limitation = 'Use a line pencil to post a linked cost adjustment. The original invoice remains visible.';
  if (collection === 'purchaseReturns' || collection === 'salesReturns') {
    limitation = 'Posted quantities and amounts belong to the original return. This editor records a reason correction.';
  }
  const values = rowValues(record, fields);
  if ('returnRate' in values && 'manual' in record && record.manual) values.returnRate = record.manual.rate;
  return { title, fields, limitation, values };
}

export function purchaseReceiptLinePermissions(data: ErpSeedData, receipt: GoodsReceipt, role: UserRole, invoice?: PurchaseInvoice) {
  const allowed = (role === 'owner_admin' || role === 'accounts_officer') && !!invoice && !invoice.reversal &&
    !data.purchaseReturns?.some(entry => entry.receiptId === receipt.id && !entry.reversal) &&
    data.stockMovements.some(move => move.sourceRef === receipt.grnNumber && move.itemId === receipt.itemId && move.stockBefore && move.cost);
  return { quantity: false, rate: allowed, costs: allowed };
}

function replace<T>(entries: T[], match: (record: T) => boolean, patch: Partial<T>): T[] {
  return entries.map(row => match(row) ? { ...row, ...patch } : row);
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
    if (value && field.options && !field.options.includes(value)) throw new Error('Choose a valid ' + field.label.toLowerCase() + '.');
    if (field.type === 'date' && value) checkDate(value);
    if (field.type === 'number') {
      const number = Number(value);
      if (!Number.isFinite(number) || (!field.signed && number < 0) || salesAmount(number) !== number) throw new Error('Enter a valid ' + field.label.toLowerCase() + '.');
      after[field.key] = number;
    } else after[field.key] = field.key === 'reconciled' ? value === 'true' : value;
  }
  const before = editor.values;
  if (Object.keys(edit.values).some(key => !editor.fields.some(field => field.key === key))) {
    throw new Error('Posted financial fields require a linked reversal or adjustment.');
  }
  if (!edit.receiptLines?.length && Object.keys(after).every(key => after[key] === before[key])) return data;
  const byId = (entry: { id: string }) => entry.id === id;
  const records: readonly RecordEntry[] = data[collection] ?? [];
  let next: ErpSeedData = { ...data, [collection]: records.map(record => getIdentity(record) === id ? { ...record, ...after } : record) };
  if ((collection === 'suppliers' || collection === 'dealers') && !Number.isSafeInteger(Number(after.paymentTermsDays ?? 0))) throw new Error('Enter a whole number of days.');
  if (collection === 'suppliers' || collection === 'dealers') {
    for (const key of ['phone', 'mobile', 'email', 'ntn', 'strn', 'cnic', 'iban']) {
      const message = key in after ? partyFieldError(key, String(after[key])) : undefined;
      if (message) throw new Error(message);
    }
    if (after.cnic) after.cnic = formatCnic(String(after.cnic));
    if (after.ntn) after.ntn = formatNtn(String(after.ntn));
    if (after.iban) after.iban = String(after.iban).replace(/\s/g, '').toUpperCase();
    const parties = collection === 'suppliers' ? data.suppliers : data.dealers;
    const duplicate = duplicatePartyError(parties, collection === 'suppliers' ? 'supplier' : 'customer',
      { name: String(after.name), ntn: String(after.ntn ?? ''), cnic: String(after.cnic ?? '') }, id);
    if (duplicate) throw new Error(duplicate);
    next = { ...next, [collection]: (next[collection] as RecordEntry[]).map(record => getIdentity(record) === id ? { ...record, ...after } : record) };
  }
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
    const numbers = invoice.receiptNumbers ?? [invoice.grnNumber];
    const summarize = (source: ErpSeedData) => edit.receiptLines!.map(change => {
      const receipt = source.goodsReceipts.find(row => row.id === change.receiptId)!;
      const terms = receiptCostTerms(source, receipt.id);
      return receipt.grnNumber + ' · ' + receipt.receivedQty + ' × PKR ' + terms.rate + ' + PKR ' + terms.landedCost;
    }).join(' · ');
    if (new Set(edit.receiptLines.map(line => line.receiptId)).size !== edit.receiptLines.length) throw new Error('Use each receipt line once.');
    before.receiptLines = summarize(data);
    for (const [index, change] of edit.receiptLines.entries()) {
      const receipt = data.goodsReceipts.find(row => row.id === change.receiptId && numbers.includes(row.grnNumber));
      if (!receipt || !purchaseReceiptLinePermissions(data, receipt, actor.role, invoice).rate) throw new Error('This receipt cannot be revalued. Check its posting and return history.');
      if (change.quantity !== receipt.receivedQty || change.gross !== receipt.grossWeightKg || change.tare !== receipt.tareWeightKg) {
        throw new Error('A rate correction cannot change the original receipt quantity or weight.');
      }
      next = adjustReceiptCost(next, { receiptId: receipt.id, rate: change.rate, landedCost: change.costs, reason,
        date: factoryDate(new Date(actor.at)), role: actor.role }, actor.id + '-cost-' + index).data;
    }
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

  }
  if (collection === 'dispatches') {
    const dispatch = data.dispatches.find(byId)!;
    if (dispatch.status !== 'ready_to_ship' && dispatch.vehicleNumber && !after.vehicleNumber) throw new Error('Keep a vehicle number on a shipment that has left the factory.');
    if (dispatch.status !== 'ready_to_ship' && dispatch.biltyNumber && !after.biltyNumber) throw new Error('Keep the transport receipt number on a dispatched shipment.');
    next.salesInvoices = replace(data.salesInvoices, invoice => invoice.invoiceNumber === dispatch.invoiceNumber,
      { vehicleNumber: String(after.vehicleNumber), driverName: String(after.driverName) });
  }
  if (collection === 'accounts') {
    next.journalEntries = data.journalEntries.map(entry => ({
      ...entry, lines: replace(entry.lines, line => line.accountCode === id, { accountName: String(after.name) }),
    }));
  }
  return { ...next, entryCorrections: [{ ...actor, collection, recordId: id, reason, before, after }, ...(data.entryCorrections ?? [])] };
}
