import { PAID_BY_CUSTOMER, PAID_TO_SUPPLIER } from './direct-payments';
import type { ErpSeedData } from './erp-seed';
import type { AccountHead, CatalogItem, SalesInvoice, SalesPriceNote, SubPageId } from './erp-types';
import { controlBalanceAt, financialAccountType, stockReconciliation } from './posted-reports';
import { invoiceBalance, invoicePriceTerms, lineRevenueSplit, orderInvoiced, saleLineProduct, salesOrderLines } from './sales';
import { orderProgress, receiptAmount, shiftDate } from './procurement';
import { partyActivity, partyStatement, supplierBillTotal } from './party-ledger';
import { cashbookKind } from './finance-registers';
import { allocatePaise, costChangeEntries, costTotal, inventoryValue, paise } from './inventory-cost';
import { availableStock, roundQuantity } from './item-master';
import { daysBetween } from './parchi';
import { itemCategory, productCategories } from './product-categories';
import { weeklyThekaLines } from './theka-payroll';
import { adjustedMovementCost, batchLaborCost, receiptCostTerms } from './cost-adjustments';
import { batchWorkerPay } from './worker-output';

/* ------------------------------------------------------------------ */
/* Catalogue                                                            */
/* ------------------------------------------------------------------ */

export type ReportCategoryId =
  | 'financial_reports' | 'sales_reports' | 'purchase_reports' | 'expense_reports'
  | 'party_reports' | 'inventory_reports' | 'production_reports' | 'payroll_reports';

export type ReportAccess = 'all' | 'accounts' | 'payroll' | 'costs';

/** period: a from–to range. as_at: a single closing date. none: always the current position. */
export type ReportRangeKind = 'period' | 'as_at' | 'none';

export interface ReportCategory {
  id: ReportCategoryId;
  label: string;
  summary: string;
}

export interface ReportContext {
  data: ErpSeedData;
  start: string;
  end: string;
  today: string;
  /** For the party ledger: which customer or supplier. */
  party?: LedgerParty;
}

export type LedgerParty = { kind: 'customer' | 'supplier'; id: string };

export type Cell = string | number | null;
export type Tone = 'danger' | 'warning' | 'success';
export type CellFormat = 'text' | 'money' | 'qty' | 'count' | 'pct' | 'date' | 'days' | 'status';

export interface ReportColumn {
  key: string;
  label: string;
  format?: CellFormat;
  /** For qty columns: the row value holding the unit (kg, pcs, …). */
  unitKey?: string;
  /** Show a share-of-total bar beside this percentage column. */
  bar?: boolean;
  /** Shown in smaller, secondary text. */
  muted?: boolean;
}

export interface ReportRow {
  id: string;
  values: Record<string, Cell>;
  /** group: a section heading row; subtotal: a section total row. */
  kind?: 'group' | 'subtotal';
  tone?: Tone;
}

export interface ReportStat {
  label: string;
  value: number | string;
  format?: CellFormat;
  tone?: Tone;
  detail?: string;
}

export interface ReportResult {
  stats: ReportStat[];
  columns: ReportColumn[];
  rows: ReportRow[];
  totals?: Record<string, Cell>;
  /** A simple bar chart of one column against another. */
  chart?: { labelKey: string; valueKey: string; format: 'money' | 'count' };
  note?: string;
  empty?: string;
}

export interface ReportDef {
  id: string;
  category: ReportCategoryId;
  title: string;
  summary: string;
  access: ReportAccess;
  range: ReportRangeKind;
  /** Older reports that have their own page. */
  page?: SubPageId;
  build?: (ctx: ReportContext) => ReportResult;
}

export const REPORT_CATEGORIES: ReportCategory[] = [
  { id: 'financial_reports', label: 'Financial statements', summary: 'Profit and loss, balance sheet, trial balance and cash flow' },
  { id: 'sales_reports', label: 'Sales', summary: 'Sales by customer, product, category and city, margins, orders and dispatch' },
  { id: 'purchase_reports', label: 'Purchases', summary: 'Purchases by supplier and material, rate history and open orders' },
  { id: 'expense_reports', label: 'Expenses', summary: 'Spending by expense head, monthly trend and payment vouchers' },
  { id: 'party_reports', label: 'Receivables & payables', summary: 'Customer and supplier balances, aging, collections and parchis' },
  { id: 'inventory_reports', label: 'Stock', summary: 'Stock value, stock summary, reorder list, slow-moving stock and ledger' },
  { id: 'production_reports', label: 'Production', summary: 'Output and yield, copper usage, material variance, crews and wastage' },
  { id: 'payroll_reports', label: 'Payroll & HR', summary: 'Thursday piecework pay, attendance and headcount' },
];

/* ------------------------------------------------------------------ */
/* Helpers                                                              */
/* ------------------------------------------------------------------ */

const r2 = (value: number) => Math.round(value * 100) / 100 || 0;
const r1 = (value: number) => Math.round(value * 10) / 10;
const sum = (values: number[]) => r2(values.reduce((total, value) => total + value, 0));
const pct = (part: number, whole: number) => (whole ? r1(part / whole * 100) : 0);
const within = (date: string, ctx: ReportContext) => date >= ctx.start && date <= ctx.end;
const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });

export function monthsBetween(start: string, end: string) {
  const months: string[] = [];
  let month = start.slice(0, 7);
  const last = end.slice(0, 7);
  while (month <= last && months.length < 240) {
    months.push(month);
    const [year, number] = month.split('-').map(Number);
    month = number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, '0')}`;
  }
  return months;
}

const monthLabel = (month: string) => monthFormat.format(new Date(month + '-01T00:00:00Z'));

function itemOf(data: ErpSeedData, id: string): CatalogItem | undefined {
  return data.items.find(item => item.id === id);
}

function shareRows(rows: ReportRow[], key: string, shareKey = 'share'): ReportRow[] {
  const total = rows.reduce((sum, row) => sum + Number(row.values[key] ?? 0), 0);
  for (const row of rows) row.values[shareKey] = pct(Number(row.values[key] ?? 0), total);
  return rows.sort((a, b) => Number(b.values[key] ?? 0) - Number(a.values[key] ?? 0));
}

function group<T>(entries: T[], key: (entry: T) => string) {
  const groups = new Map<string, T[]>();
  for (const entry of entries) {
    const id = key(entry);
    groups.set(id, [...(groups.get(id) ?? []), entry]);
  }
  return groups;
}

const shareColumn: ReportColumn = { key: 'share', label: 'Share', format: 'pct', bar: true };

/* ---------- Sales ---------- */

/** `adjustment` marks a price correction or void posted after the invoice: it moves sales, not the invoice count. */
type SaleLine = { invoiceId: string; invoiceNumber: string; date: string; dealerId: string; itemId: string; noStock?: boolean; qty: number; amount: number; cost: number; adjustment?: boolean };
type SaleReturnLine = { id: string; number: string; date: string; dealerId: string; itemId: string; qty: number; credit: number; cost: number; reason: string; condition?: string; noStock?: boolean };

/** Products typed on an invoice have no item record, so reports group them by the name that was typed. */
const TYPED = 'typed:';
const soldItemId = (line: SalesInvoice['lines'][number]) => line.itemId || TYPED + (line.description ?? '').toUpperCase();
/** Names of the typed products, as first written, by the id used in reports. */
const typedNames = (data: ErpSeedData) => new Map(data.salesInvoices.flatMap(invoice => invoice.lines)
  .filter(line => !line.itemId).map(line => [soldItemId(line), line.description ?? 'Typed product']));
const NO_STOCK_NOTE = 'Products billed without stock have no recorded cost, so their whole sale price shows as profit.';

export function postedSales(data: ErpSeedData) {
  return data.salesInvoices.filter(invoice => invoice.status === 'posted' && !invoice.voidedDate);
}

/** Revenue of each line as posted on the invoice, excluding tax, in paise. Adds up to the invoice's revenue posting. */
function postedLineRevenue(invoice: SalesInvoice) {
  const gross = invoice.lines.map(line => paise(line.qty * line.unitPrice));
  const subtotal = gross.reduce((total, value) => total + value, 0);
  const taxable = subtotal - paise(invoice.discount ?? 0);
  let cumulative = 0;
  let previous = 0;
  return gross.map(value => {
    cumulative += value;
    const allocated = subtotal ? allocatePaise(taxable, cumulative, subtotal, 1) : 0;
    const line = allocated - previous;
    previous = allocated;
    return line;
  });
}

/** A price correction's revenue by line. Notes posted before lines were recorded are split by each line's price change. */
function noteLineRevenue(data: ErpSeedData, invoice: SalesInvoice, note: SalesPriceNote) {
  if (note.lineRevenue) return note.lineRevenue.map(value => paise(value));
  const revenue = -data.journalEntries.filter(entry => entry.sourceRef === note.number).flatMap(entry => entry.lines)
    .filter(line => line.accountCode === '4010').reduce((total, line) => total + paise(line.debit) - paise(line.credit), 0);
  const earlier = (data.salesPriceNotes ?? []).filter(entry => entry.invoiceId === invoice.id && entry.date <= note.date && entry.id !== note.id && entry.at < note.at)
    .sort((a, b) => b.at.localeCompare(a.at))[0];
  const before = earlier?.unitPrices ?? invoice.lines.map(line => line.unitPrice);
  const after = note.voidsInvoice ? invoice.lines.map(() => 0) : note.unitPrices;
  let weights = invoice.lines.map((line, index) => paise(line.qty * ((after[index] ?? 0) - (before[index] ?? 0))));
  if (!weights.some(Boolean)) weights = invoice.lines.map(line => paise(line.qty * line.unitPrice));
  return lineRevenueSplit(weights, revenue);
}

/**
 * Sales lines on the same basis as the books: each invoice at its posted amounts on its own date, each later price
 * correction restated to the invoice's date, and a void on the date it was posted. Net sales therefore agree with the
 * profit and loss in any period.
 */
function saleLines(ctx: ReportContext): SaleLine[] {
  const { data } = ctx;
  const lines: SaleLine[] = [];
  const invoices = new Map(data.salesInvoices.map(invoice => [invoice.id, invoice]));
  for (const invoice of data.salesInvoices) {
    if (invoice.status !== 'posted' || !within(invoice.date, ctx)) continue;
    const revenue = postedLineRevenue(invoice);
    invoice.lines.forEach((line, index) => lines.push({ invoiceId: invoice.id, invoiceNumber: invoice.invoiceNumber, date: invoice.date,
      dealerId: invoice.dealerId, itemId: soldItemId(line), noStock: line.noStock, qty: line.qty, amount: revenue[index] / 100, cost: line.lineCogs }));
  }
  for (const note of data.salesPriceNotes ?? []) {
    const invoice = invoices.get(note.invoiceId);
    const noteDate = note.postedDate ?? note.date;
    if (!invoice || !within(noteDate, ctx)) continue;
    const revenue = noteLineRevenue(data, invoice, note);
    invoice.lines.forEach((line, index) => {
      // A void brings the units back into stock at the cost they left at.
      const back = note.voidsInvoice && line.stockMovementId ? data.stockMovements.find(move => move.reversesMovementId === line.stockMovementId && move.sourceRef === note.number) : undefined;
      lines.push({ invoiceId: invoice.id, invoiceNumber: note.number, date: noteDate, dealerId: invoice.dealerId, itemId: soldItemId(line), noStock: line.noStock,
        qty: note.voidsInvoice ? -line.qty : 0, amount: (revenue[index] ?? 0) / 100, cost: back ? -back.totalValue : 0, adjustment: true });
    });
  }
  return lines;
}

/** Returns on the date they were posted, and a reversed return taken back out on the date it was reversed. */
function saleReturns(ctx: ReportContext): SaleReturnLine[] {
  const { data } = ctx;
  return (data.salesReturns ?? []).flatMap(entry => {
    const invoice = entry.manual ? undefined : data.salesInvoices.find(row => row.id === entry.invoiceId);
    const line = invoice?.lines[entry.lineIndex ?? -1];
    const dealerId = entry.manual?.partyId ?? invoice?.dealerId;
    const itemId = entry.manual?.itemId ?? (line && soldItemId(line));
    if (!dealerId || !itemId) return [];
    const credit = r2(entry.credit - (entry.tax ?? 0));
    const rows: SaleReturnLine[] = [];
    if (within(entry.date, ctx)) {
      rows.push({ id: entry.id, number: entry.number, date: entry.date, dealerId, itemId, qty: entry.quantity, credit, cost: entry.recoveredCost,
        reason: entry.reason, condition: entry.condition, noStock: entry.noStock });
    }
    if (entry.reversal && within(entry.reversal.date, ctx)) {
      const received = data.stockMovements.find(move => move.sourceType === 'sales_return' && move.sourceRef === entry.number && move.itemId === itemId && !move.reversesMovementId);
      const reversed = received && data.stockMovements.find(move => move.reversesMovementId === received.id);
      rows.push({ id: entry.id + '-reversal', number: entry.reversal.number, date: entry.reversal.date, dealerId, itemId, qty: -entry.quantity,
        credit: -credit, cost: -(reversed?.totalValue ?? entry.recoveredCost), reason: 'Reversal of ' + entry.number, condition: entry.condition });
    }
    return rows;
  });
}

/** Cost corrections (PCA/LCA) on units sold or returned in the period, by item: the same amounts the P&L books to 5010. */
function saleCostCorrections(ctx: ReportContext) {
  const byItem = new Map<string, number>();
  for (const { move, cost, date } of costChangeEntries(ctx.data)) {
    if (!within(date, ctx) || (move.sourceType !== 'sales_invoice' && move.sourceType !== 'sales_return')) continue;
    byItem.set(move.itemId, (byItem.get(move.itemId) ?? 0) + costTotal(cost) * (move.direction === 'out' ? 1 : -1));
  }
  return byItem;
}
const correctionFor = (corrections: Map<string, number>, itemIds: Iterable<string>) => {
  let total = 0;
  for (const id of new Set(itemIds)) total += corrections.get(id) ?? 0;
  return total / 100;
};

const dealerName = (data: ErpSeedData, id: string) => data.dealers.find(dealer => dealer.id === id)?.name ?? 'Unknown customer';
const supplierName = (data: ErpSeedData, id: string) => data.suppliers.find(supplier => supplier.id === id)?.name ?? 'Unknown supplier';

function salesByCustomer(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const returns = saleReturns(ctx);
  const ids = new Set([...lines.map(line => line.dealerId), ...returns.map(entry => entry.dealerId)]);
  const rows = shareRows([...ids].map(id => {
    const own = lines.filter(line => line.dealerId === id);
    const back = returns.filter(entry => entry.dealerId === id);
    const dealer = ctx.data.dealers.find(row => row.id === id);
    const gross = sum(own.map(line => line.amount));
    const returned = sum(back.map(entry => entry.credit));
    return { id, values: {
      customer: dealer?.name ?? 'Unknown customer', code: dealer?.code ?? '', city: dealer?.city ?? '',
      invoices: new Set(own.filter(line => !line.adjustment).map(line => line.invoiceId)).size, qty: sum(own.map(line => line.qty)) - sum(back.map(entry => entry.qty)),
      gross, returns: returned, net: r2(gross - returned),
    } };
  }), 'net');
  const net = sum(rows.map(row => Number(row.values.net)));
  const invoices = new Set(lines.filter(line => !line.adjustment).map(line => line.invoiceId)).size;
  return {
    stats: [
      { label: 'Net sales', value: net, format: 'money' },
      { label: 'Customers billed', value: rows.length, format: 'count' },
      { label: 'Average invoice', value: invoices ? r2(sum(lines.map(line => line.amount)) / invoices) : 0, format: 'money', detail: invoices + ' invoices' },
      { label: 'Top customer', value: rows[0] ? Number(rows[0].values.share) : 0, format: 'pct', detail: rows[0] ? String(rows[0].values.customer) : 'No sales' },
    ],
    columns: [
      { key: 'customer', label: 'Customer' }, { key: 'city', label: 'City', muted: true },
      { key: 'invoices', label: 'Invoices', format: 'count' }, { key: 'qty', label: 'Units (net)', format: 'count' },
      { key: 'gross', label: 'Invoiced', format: 'money' }, { key: 'returns', label: 'Returns', format: 'money' },
      { key: 'net', label: 'Net sales', format: 'money' }, shareColumn,
    ],
    rows,
    totals: { invoices, qty: sum(rows.map(row => Number(row.values.qty))), gross: sum(rows.map(row => Number(row.values.gross))),
      returns: sum(rows.map(row => Number(row.values.returns))), net },
    empty: 'No posted sales in this period.',
  };
}

function salesByItem(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const returns = saleReturns(ctx);
  const typed = typedNames(ctx.data);
  const ids = new Set([...lines.map(line => line.itemId), ...returns.map(entry => entry.itemId)]);
  const rows = shareRows([...ids].map(id => {
    const own = lines.filter(line => line.itemId === id);
    const back = returns.filter(entry => entry.itemId === id);
    const item = itemOf(ctx.data, id);
    const sold = sum(own.map(line => line.qty));
    const returned = sum(back.map(entry => entry.qty));
    const net = r2(sum(own.map(line => line.amount)) - sum(back.map(entry => entry.credit)));
    const netQty = sold - returned;
    return { id, values: { item: item?.name ?? typed.get(id) ?? 'Unknown item', sku: item?.sku ?? '', sold, returned, netQty, net,
      price: netQty ? r2(net / netQty) : 0 } };
  }), 'net');
  const net = sum(rows.map(row => Number(row.values.net)));
  const units = sum(rows.map(row => Number(row.values.netQty)));
  return {
    stats: [
      { label: 'Net sales', value: net, format: 'money' },
      { label: 'Units sold (net)', value: units, format: 'count' },
      { label: 'Average price', value: units ? r2(net / units) : 0, format: 'money', detail: 'per unit, after discounts' },
      { label: 'Best seller', value: rows[0] ? Number(rows[0].values.netQty) : 0, format: 'count', detail: rows[0] ? String(rows[0].values.item) : 'No sales' },
    ],
    columns: [
      { key: 'item', label: 'Item' }, { key: 'sku', label: 'Code', muted: true },
      { key: 'sold', label: 'Sold', format: 'count' }, { key: 'returned', label: 'Returned', format: 'count' },
      { key: 'netQty', label: 'Net qty', format: 'count' }, { key: 'price', label: 'Avg price', format: 'money' },
      { key: 'net', label: 'Net sales', format: 'money' }, shareColumn,
    ],
    rows,
    totals: { sold: sum(rows.map(row => Number(row.values.sold))), returned: sum(rows.map(row => Number(row.values.returned))), netQty: units, net },
    empty: 'No posted sales in this period.',
  };
}

function salesByCategory(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const returns = saleReturns(ctx);
  const categories = productCategories(ctx.data);
  const categoryOf = (itemId: string) => {
    if (itemId.startsWith(TYPED)) return 'Not in items list';
    const item = itemOf(ctx.data, itemId);
    return (item && itemCategory(item, categories)?.name) || 'No category';
  };
  const corrections = saleCostCorrections(ctx);
  const names = new Set([...lines.map(line => categoryOf(line.itemId)), ...returns.map(entry => categoryOf(entry.itemId)),
    ...[...corrections.keys()].map(categoryOf)]);
  const rows = shareRows([...names].map(name => {
    const own = lines.filter(line => categoryOf(line.itemId) === name);
    const back = returns.filter(entry => categoryOf(entry.itemId) === name);
    const net = r2(sum(own.map(line => line.amount)) - sum(back.map(entry => entry.credit)));
    const corrected = correctionFor(corrections, [...corrections.keys()].filter(id => categoryOf(id) === name));
    const cost = r2(sum(own.map(line => line.cost)) - sum(back.map(entry => entry.cost)) + corrected);
    const profit = r2(net - cost);
    return { id: name, tone: profit < 0 ? 'danger' as const : undefined, values: {
      category: name, products: new Set([...own.map(line => line.itemId), ...back.map(entry => entry.itemId)]).size,
      qty: sum(own.map(line => line.qty)) - sum(back.map(entry => entry.qty)), net, cost, profit, margin: pct(profit, net) } };
  }), 'net');
  const net = sum(rows.map(row => Number(row.values.net)));
  const cost = sum(rows.map(row => Number(row.values.cost)));
  return {
    stats: [
      { label: 'Net sales', value: net, format: 'money' },
      { label: 'Gross profit', value: r2(net - cost), format: 'money', detail: pct(net - cost, net) + '% margin' },
      { label: 'Categories sold', value: rows.length, format: 'count' },
      { label: 'Top category', value: rows[0] ? Number(rows[0].values.share) : 0, format: 'pct', detail: rows[0] ? String(rows[0].values.category) : 'No sales' },
    ],
    columns: [
      { key: 'category', label: 'Product category' }, { key: 'products', label: 'Products', format: 'count' },
      { key: 'qty', label: 'Units (net)', format: 'count' }, { key: 'net', label: 'Net sales', format: 'money' },
      { key: 'cost', label: 'Cost of goods sold', format: 'money' }, { key: 'profit', label: 'Gross profit', format: 'money' },
      { key: 'margin', label: 'Margin', format: 'pct' }, shareColumn,
    ],
    rows,
    totals: { qty: sum(rows.map(row => Number(row.values.qty))), net, cost, profit: r2(net - cost) },
    ...(lines.some(line => line.noStock) ? { note: NO_STOCK_NOTE } : {}),
    empty: 'No posted sales in this period.',
  };
}

function salesByCity(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const returns = saleReturns(ctx);
  const city = (id: string) => ctx.data.dealers.find(dealer => dealer.id === id)?.city || 'No city';
  const cities = new Set([...lines.map(line => city(line.dealerId)), ...returns.map(entry => city(entry.dealerId))]);
  const rows = shareRows([...cities].map(name => {
    const own = lines.filter(line => city(line.dealerId) === name);
    const back = returns.filter(entry => city(entry.dealerId) === name);
    return { id: name, values: { city: name, customers: new Set(own.map(line => line.dealerId)).size,
      invoices: new Set(own.filter(line => !line.adjustment).map(line => line.invoiceId)).size, qty: sum(own.map(line => line.qty)) - sum(back.map(entry => entry.qty)),
      net: r2(sum(own.map(line => line.amount)) - sum(back.map(entry => entry.credit))) } };
  }), 'net');
  const net = sum(rows.map(row => Number(row.values.net)));
  return {
    stats: [
      { label: 'Net sales', value: net, format: 'money' },
      { label: 'Cities', value: rows.length, format: 'count' },
      { label: 'Top city', value: rows[0] ? Number(rows[0].values.share) : 0, format: 'pct', detail: rows[0] ? String(rows[0].values.city) : 'No sales' },
    ],
    columns: [
      { key: 'city', label: 'City' }, { key: 'customers', label: 'Customers', format: 'count' },
      { key: 'invoices', label: 'Invoices', format: 'count' }, { key: 'qty', label: 'Units (net)', format: 'count' },
      { key: 'net', label: 'Net sales', format: 'money' }, shareColumn,
    ],
    rows,
    totals: { invoices: new Set(lines.filter(line => !line.adjustment).map(line => line.invoiceId)).size, qty: sum(rows.map(row => Number(row.values.qty))), net },
    empty: 'No posted sales in this period.',
  };
}

function salesTrend(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const returns = saleReturns(ctx);
  let previous: number | undefined;
  const rows = (lines.length || returns.length ? monthsBetween(ctx.start, ctx.end) : []).map(month => {
    const own = lines.filter(line => line.date.startsWith(month));
    const back = returns.filter(entry => entry.date.startsWith(month));
    const gross = sum(own.map(line => line.amount));
    const returned = sum(back.map(entry => entry.credit));
    const net = r2(gross - returned);
    const change = previous === undefined || previous === 0 ? null : r1((net - previous) / previous * 100);
    previous = net;
    return { id: month, values: { month: monthLabel(month), invoices: new Set(own.filter(line => !line.adjustment).map(line => line.invoiceId)).size,
      qty: sum(own.map(line => line.qty)), gross, returns: returned, net, change } };
  });
  const net = sum(rows.map(row => Number(row.values.net)));
  const best = [...rows].sort((a, b) => Number(b.values.net) - Number(a.values.net))[0];
  return {
    stats: [
      { label: 'Net sales', value: net, format: 'money' },
      { label: 'Monthly average', value: rows.length ? r2(net / rows.length) : 0, format: 'money', detail: rows.length + ' months' },
      { label: 'Best month', value: best ? Number(best.values.net) : 0, format: 'money', detail: best ? String(best.values.month) : '' },
    ],
    columns: [
      { key: 'month', label: 'Month' }, { key: 'invoices', label: 'Invoices', format: 'count' },
      { key: 'qty', label: 'Units', format: 'count' }, { key: 'gross', label: 'Invoiced', format: 'money' },
      { key: 'returns', label: 'Returns', format: 'money' }, { key: 'net', label: 'Net sales', format: 'money' },
      { key: 'change', label: 'vs last month', format: 'pct' },
    ],
    rows,
    totals: { invoices: sum(rows.map(row => Number(row.values.invoices))), qty: sum(rows.map(row => Number(row.values.qty))),
      gross: sum(rows.map(row => Number(row.values.gross))), returns: sum(rows.map(row => Number(row.values.returns))), net },
    chart: { labelKey: 'month', valueKey: 'net', format: 'money' },
    empty: 'No posted sales in this period.',
  };
}

function salesMargin(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const returns = saleReturns(ctx);
  const corrections = saleCostCorrections(ctx);
  const typed = typedNames(ctx.data);
  const ids = new Set([...lines.map(line => line.itemId), ...returns.map(entry => entry.itemId), ...corrections.keys()]);
  const rows = [...ids].map(id => {
    const own = lines.filter(line => line.itemId === id);
    const back = returns.filter(entry => entry.itemId === id);
    const item = itemOf(ctx.data, id);
    const sales = r2(sum(own.map(line => line.amount)) - sum(back.map(entry => entry.credit)));
    const cost = r2(sum(own.map(line => line.cost)) - sum(back.map(entry => entry.cost)) + correctionFor(corrections, [id]));
    const profit = r2(sales - cost);
    const margin = pct(profit, sales);
    return { id, tone: profit < 0 ? 'danger' as const : margin < 10 ? 'warning' as const : undefined,
      values: { item: item?.name ?? typed.get(id) ?? 'Unknown item', qty: sum(own.map(line => line.qty)) - sum(back.map(entry => entry.qty)), sales, cost, profit, margin,
        unitProfit: 0 } };
  }).sort((a, b) => Number(b.values.profit) - Number(a.values.profit));
  for (const row of rows) row.values.unitProfit = Number(row.values.qty) ? r2(Number(row.values.profit) / Number(row.values.qty)) : 0;
  const sales = sum(rows.map(row => Number(row.values.sales)));
  const cost = sum(rows.map(row => Number(row.values.cost)));
  return {
    stats: [
      { label: 'Net sales', value: sales, format: 'money' },
      { label: 'Cost of goods sold', value: cost, format: 'money' },
      { label: 'Gross profit', value: r2(sales - cost), format: 'money', tone: sales - cost < 0 ? 'danger' : 'success' },
      { label: 'Gross margin', value: pct(sales - cost, sales), format: 'pct' },
    ],
    columns: [
      { key: 'item', label: 'Item' }, { key: 'qty', label: 'Units (net)', format: 'count' },
      { key: 'sales', label: 'Net sales', format: 'money' }, { key: 'cost', label: 'Cost', format: 'money' },
      { key: 'profit', label: 'Gross profit', format: 'money' }, { key: 'unitProfit', label: 'Profit per unit', format: 'money' },
      { key: 'margin', label: 'Margin', format: 'pct' },
    ],
    rows,
    totals: { qty: sum(rows.map(row => Number(row.values.qty))), sales, cost, profit: r2(sales - cost), margin: pct(sales - cost, sales) },
    note: 'Cost is the stock cost recorded on each invoice line, less the cost recovered on returns, plus any later purchase or labour rate correction on those units, booked back on the sale date.'
      + (lines.some(line => line.noStock) ? ' ' + NO_STOCK_NOTE : ''),
    empty: 'No posted sales in this period.',
  };
}

function salesRegister(ctx: ReportContext): ReportResult {
  const lines = saleLines(ctx);
  const rows = postedSales(ctx.data).filter(invoice => within(invoice.date, ctx)).map(invoice => {
    const own = lines.filter(line => line.invoiceId === invoice.id);
    const amount = sum(own.map(line => line.amount));
    const balance = invoiceBalance(ctx.data, invoice);
    const overdue = balance > 0.004 && invoice.dueDate < ctx.today;
    const status = balance <= 0.004 ? 'paid' : overdue ? 'overdue' : invoice.paidAmount > 0 ? 'partial' : 'unpaid';
    return { id: invoice.id, tone: overdue ? 'danger' as const : undefined, values: {
      number: invoice.invoiceNumber, date: invoice.date, customer: dealerName(ctx.data, invoice.dealerId),
      qty: sum(own.map(line => line.qty)), amount, paid: invoice.paidAmount, balance, due: invoice.dueDate, status,
    } };
  }).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const amount = sum(rows.map(row => Number(row.values.amount)));
  const balance = sum(rows.map(row => Number(row.values.balance)));
  const overdue = rows.filter(row => row.values.status === 'overdue');
  return {
    stats: [
      { label: 'Invoiced', value: amount, format: 'money', detail: rows.length + ' invoices' },
      { label: 'Collected', value: sum(rows.map(row => Number(row.values.paid))), format: 'money' },
      { label: 'Still to collect', value: balance, format: 'money' },
      { label: 'Overdue', value: sum(overdue.map(row => Number(row.values.balance))), format: 'money', tone: overdue.length ? 'danger' : undefined,
        detail: overdue.length + ' invoices past due' },
    ],
    columns: [
      { key: 'number', label: 'Invoice' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'customer', label: 'Customer' },
      { key: 'qty', label: 'Units', format: 'count' }, { key: 'amount', label: 'Amount', format: 'money' },
      { key: 'paid', label: 'Paid', format: 'money' }, { key: 'balance', label: 'Balance', format: 'money' },
      { key: 'due', label: 'Due', format: 'date' }, { key: 'status', label: 'Status', format: 'status' },
    ],
    rows,
    totals: { qty: sum(rows.map(row => Number(row.values.qty))), amount, paid: sum(rows.map(row => Number(row.values.paid))), balance },
    note: 'Balance is after returns, price corrections and refunds.',
    empty: 'No posted sales invoices in this period.',
  };
}

function salesReturnsReport(ctx: ReportContext): ReportResult {
  const returns = saleReturns(ctx);
  const typed = typedNames(ctx.data);
  const rows = returns.map(entry => ({ id: entry.id, values: {
    number: entry.number, date: entry.date, customer: dealerName(ctx.data, entry.dealerId), item: itemOf(ctx.data, entry.itemId)?.name ?? typed.get(entry.itemId) ?? 'Unknown item',
    qty: entry.qty, credit: entry.credit, condition: entry.noStock ? 'Credit only' : entry.condition === 'quarantine' ? 'Quarantine' : 'Back to stock', reason: entry.reason,
  } })).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const sold = sum(saleLines(ctx).map(line => line.qty));
  const qty = sum(returns.map(entry => entry.qty));
  return {
    stats: [
      { label: 'Return credit', value: sum(returns.map(entry => entry.credit)), format: 'money' },
      { label: 'Units returned', value: qty, format: 'count' },
      { label: 'Return rate', value: pct(qty, sold), format: 'pct', detail: 'of goods sold in this period', tone: pct(qty, sold) > 5 ? 'warning' : undefined },
    ],
    columns: [
      { key: 'number', label: 'Return' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'customer', label: 'Customer' },
      { key: 'item', label: 'Item' }, { key: 'qty', label: 'Qty', format: 'count' }, { key: 'credit', label: 'Credit', format: 'money' },
      { key: 'condition', label: 'Condition', muted: true }, { key: 'reason', label: 'Reason', muted: true },
    ],
    rows,
    totals: { qty, credit: sum(returns.map(entry => entry.credit)) },
    empty: 'No sales returns in this period.',
  };
}

function openSalesOrders(ctx: ReportContext): ReportResult {
  const rows = (ctx.data.salesOrders ?? []).flatMap(order => salesOrderLines(order).flatMap((line, index) => {
    const invoiced = orderInvoiced(ctx.data, order, line);
    const pending = Math.max(0, line.quantity - invoiced);
    if (pending <= 0) return [];
    const late = Boolean(order.deliveryDate && order.deliveryDate < ctx.today);
    return [{ id: order.id + ':' + index, tone: late ? 'danger' as const : undefined, values: {
      number: order.number, date: order.date, customer: dealerName(ctx.data, order.dealerId), item: saleLineProduct(line, itemOf(ctx.data, line.itemId)).name,
      ordered: line.quantity, invoiced, pending, value: r2(pending * line.unitPrice), delivery: order.deliveryDate ?? null,
      status: late ? 'overdue' : invoiced > 0 ? 'partial' : 'open',
    } }];
  })).sort((a, b) => String(a.values.delivery ?? '9999').localeCompare(String(b.values.delivery ?? '9999')));
  const late = rows.filter(row => row.values.status === 'overdue');
  return {
    stats: [
      { label: 'Units still to supply', value: sum(rows.map(row => Number(row.values.pending))), format: 'count' },
      { label: 'Order value pending', value: sum(rows.map(row => Number(row.values.value))), format: 'money' },
      { label: 'Late orders', value: new Set(late.map(row => row.values.number)).size, format: 'count', tone: late.length ? 'danger' : undefined,
        detail: 'past the promised delivery date' },
    ],
    columns: [
      { key: 'number', label: 'Order' }, { key: 'date', label: 'Ordered', format: 'date' }, { key: 'customer', label: 'Customer' },
      { key: 'item', label: 'Item' }, { key: 'ordered', label: 'Ordered', format: 'count' }, { key: 'invoiced', label: 'Invoiced', format: 'count' },
      { key: 'pending', label: 'Pending', format: 'count' }, { key: 'value', label: 'Pending value', format: 'money' },
      { key: 'delivery', label: 'Delivery', format: 'date' }, { key: 'status', label: 'Status', format: 'status' },
    ],
    rows,
    totals: { pending: sum(rows.map(row => Number(row.values.pending))), value: sum(rows.map(row => Number(row.values.value))) },
    empty: 'Every sales order has been invoiced in full.',
  };
}

function dispatchReport(ctx: ReportContext): ReportResult {
  // A voided invoice never leaves the factory, so its shipment is not part of the dispatch picture.
  const voided = new Set(ctx.data.salesInvoices.filter(invoice => invoice.voidedDate).map(invoice => invoice.invoiceNumber));
  const rows = ctx.data.dispatches.filter(entry => within(entry.date, ctx) && !voided.has(entry.invoiceNumber)).map(entry => ({ id: entry.id, values: {
    number: entry.dispatchNumber, date: entry.date, invoice: entry.invoiceNumber, customer: dealerName(ctx.data, entry.dealerId),
    vehicle: entry.vehicleNumber || null, bilty: entry.biltyNumber || null, cartons: entry.cartons, status: entry.status,
  } })).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const count = (status: string) => rows.filter(row => row.values.status === status).length;
  return {
    stats: [
      { label: 'Ready to ship', value: count('ready_to_ship'), format: 'count', tone: count('ready_to_ship') ? 'warning' : undefined },
      { label: 'On the road', value: count('dispatched'), format: 'count' },
      { label: 'Delivered', value: count('delivered'), format: 'count' },
      { label: 'Cartons sent', value: sum(rows.filter(row => row.values.status !== 'ready_to_ship').map(row => Number(row.values.cartons))), format: 'count' },
    ],
    columns: [
      { key: 'number', label: 'Dispatch' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'invoice', label: 'Invoice' },
      { key: 'customer', label: 'Customer' }, { key: 'vehicle', label: 'Vehicle', muted: true }, { key: 'bilty', label: 'Bilty', muted: true },
      { key: 'cartons', label: 'Cartons', format: 'count' }, { key: 'status', label: 'Status', format: 'status' },
    ],
    rows,
    totals: { cartons: sum(rows.map(row => Number(row.values.cartons))) },
    empty: 'No dispatches in this period.',
  };
}

/* ---------- Purchases ---------- */

/** A receipt's value at its corrected rate and landed cost, when a purchase cost adjustment has revised them. */
function correctedReceiptAmount(data: ErpSeedData, receipt: ErpSeedData['goodsReceipts'][number]) {
  const terms = receiptCostTerms(data, receipt.id);
  return receiptAmount({ ...receipt, unitPrice: terms.rate, landedCost: terms.landedCost });
}

function receiptsIn(ctx: ReportContext) {
  return ctx.data.goodsReceipts.filter(receipt => receipt.status === 'posted' && !receipt.reversedDate && within(receipt.date, ctx));
}

function purchaseReturnsIn(ctx: ReportContext) {
  type Line = { id: string; number: string; date: string; quantity: number; credit: number; reason: string; supplierId: string; itemId: string; reference: string };
  return (ctx.data.purchaseReturns ?? []).filter(entry => !entry.reversal && within(entry.date, ctx)).flatMap((entry): Line[] => {
    const base = { id: entry.id, number: entry.number, date: entry.date, quantity: entry.quantity, credit: entry.credit, reason: entry.reason };
    if (entry.manual) return [{ ...base, supplierId: entry.manual.partyId, itemId: entry.manual.itemId, reference: entry.manual.reference }];
    const receipt = ctx.data.goodsReceipts.find(row => row.id === entry.receiptId);
    return receipt ? [{ ...base, supplierId: receipt.supplierId, itemId: receipt.itemId, reference: receipt.grnNumber }] : [];
  });
}

function purchasesBySupplier(ctx: ReportContext): ReportResult {
  const receipts = receiptsIn(ctx);
  const returns = purchaseReturnsIn(ctx);
  const ids = new Set([...receipts.map(row => row.supplierId), ...returns.map(row => row.supplierId)]);
  const rows = shareRows([...ids].map(id => {
    const own = receipts.filter(row => row.supplierId === id);
    const supplier = ctx.data.suppliers.find(row => row.id === id);
    const amount = sum(own.map(row => correctedReceiptAmount(ctx.data, row)));
    const returned = sum(returns.filter(row => row.supplierId === id).map(row => row.credit));
    return { id, values: { supplier: supplier?.name ?? 'Unknown supplier', city: supplier?.city ?? '', receipts: own.length,
      materials: new Set(own.map(row => row.itemId)).size, amount, returns: returned, net: r2(amount - returned) } };
  }), 'net');
  const net = sum(rows.map(row => Number(row.values.net)));
  return {
    stats: [
      { label: 'Net purchases', value: net, format: 'money' },
      { label: 'Suppliers used', value: rows.length, format: 'count' },
      { label: 'Goods receipts', value: receipts.length, format: 'count' },
      { label: 'Largest supplier', value: rows[0] ? Number(rows[0].values.share) : 0, format: 'pct', detail: rows[0] ? String(rows[0].values.supplier) : 'No purchases' },
    ],
    columns: [
      { key: 'supplier', label: 'Supplier' }, { key: 'city', label: 'City', muted: true }, { key: 'receipts', label: 'Receipts', format: 'count' },
      { key: 'materials', label: 'Materials', format: 'count' }, { key: 'amount', label: 'Received', format: 'money' },
      { key: 'returns', label: 'Returned', format: 'money' }, { key: 'net', label: 'Net purchases', format: 'money' }, shareColumn,
    ],
    rows,
    totals: { receipts: receipts.length, amount: sum(rows.map(row => Number(row.values.amount))), returns: sum(rows.map(row => Number(row.values.returns))), net },
    note: 'Amounts are goods received at the receipt rate plus landed cost (freight, loading).',
    empty: 'No goods received in this period.',
  };
}

function purchasesByItem(ctx: ReportContext): ReportResult {
  const receipts = receiptsIn(ctx);
  const returns = purchaseReturnsIn(ctx);
  const ids = new Set([...receipts.map(row => row.itemId), ...returns.map(row => row.itemId)]);
  const rows = shareRows([...ids].map(id => {
    const item = itemOf(ctx.data, id);
    const unit = item?.baseUnit ?? 'pcs';
    const own = receipts.filter(row => row.itemId === id);
    const back = returns.filter(row => row.itemId === id);
    const received = roundQuantity(own.reduce((total, row) => total + row.receivedQty, 0), unit);
    const returned = roundQuantity(back.reduce((total, row) => total + row.quantity, 0), unit);
    const amount = sum(own.map(row => correctedReceiptAmount(ctx.data, row)));
    const net = r2(amount - sum(back.map(row => row.credit)));
    return { id, values: { item: item?.name ?? 'Unknown item', unit, received, returned, netQty: roundQuantity(received - returned, unit),
      rate: received ? r2(amount / received) : 0, net } };
  }), 'net');
  return {
    stats: [
      { label: 'Net purchases', value: sum(rows.map(row => Number(row.values.net))), format: 'money' },
      { label: 'Materials bought', value: rows.length, format: 'count' },
      { label: 'Biggest spend', value: rows[0] ? Number(rows[0].values.share) : 0, format: 'pct', detail: rows[0] ? String(rows[0].values.item) : 'No purchases' },
    ],
    columns: [
      { key: 'item', label: 'Material' }, { key: 'received', label: 'Received', format: 'qty', unitKey: 'unit' },
      { key: 'returned', label: 'Returned', format: 'qty', unitKey: 'unit' }, { key: 'netQty', label: 'Net qty', format: 'qty', unitKey: 'unit' },
      { key: 'rate', label: 'Avg landed rate', format: 'money' }, { key: 'net', label: 'Net purchases', format: 'money' }, shareColumn,
    ],
    rows,
    totals: { net: sum(rows.map(row => Number(row.values.net))) },
    empty: 'No goods received in this period.',
  };
}

function purchaseRates(ctx: ReportContext): ReportResult {
  const posted = ctx.data.goodsReceipts.filter(receipt => receipt.status === 'posted' && !receipt.reversedDate)
    .sort((a, b) => a.date.localeCompare(b.date) || a.grnNumber.localeCompare(b.grnNumber));
  const last = new Map<string, number>();
  const rows: ReportRow[] = [];
  for (const receipt of posted) {
    const before = last.get(receipt.itemId);
    const unitPrice = receiptCostTerms(ctx.data, receipt.id).rate;
    last.set(receipt.itemId, unitPrice);
    if (!within(receipt.date, ctx)) continue;
    const item = itemOf(ctx.data, receipt.itemId);
    const change = before ? r1((unitPrice - before) / before * 100) : null;
    rows.push({ id: receipt.id, tone: change !== null && change > 5 ? 'danger' : change !== null && change > 0 ? 'warning' : undefined, values: {
      item: item?.name ?? 'Unknown item', date: receipt.date, grn: receipt.grnNumber, supplier: supplierName(ctx.data, receipt.supplierId),
      qty: receipt.receivedQty, unit: item?.baseUnit ?? 'pcs', rate: unitPrice, previous: before ?? null, change,
    } });
  }
  rows.sort((a, b) => String(a.values.item).localeCompare(String(b.values.item)) || String(b.values.date).localeCompare(String(a.values.date)));
  const rises = rows.filter(row => Number(row.values.change) > 0).length;
  return {
    stats: [
      { label: 'Receipts priced', value: rows.length, format: 'count' },
      { label: 'Rate increases', value: rises, format: 'count', tone: rises ? 'warning' : undefined, detail: 'compared with the previous receipt' },
      { label: 'Rate decreases', value: rows.filter(row => Number(row.values.change) < 0).length, format: 'count' },
    ],
    columns: [
      { key: 'item', label: 'Material' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'grn', label: 'Receipt', muted: true },
      { key: 'supplier', label: 'Supplier' }, { key: 'qty', label: 'Qty', format: 'qty', unitKey: 'unit' },
      { key: 'previous', label: 'Previous rate', format: 'money' }, { key: 'rate', label: 'Rate', format: 'money' },
      { key: 'change', label: 'Change', format: 'pct' },
    ],
    rows,
    note: 'Rates are per unit before landed cost. Increases above 5% are marked red.',
    empty: 'No goods received in this period.',
  };
}

function openPurchaseOrders(ctx: ReportContext): ReportResult {
  const rows = ctx.data.purchaseOrders.flatMap(order => {
    const progress = orderProgress(ctx.data, order);
    if (progress.remaining <= 0) return [];
    const item = itemOf(ctx.data, order.itemId);
    const late = order.expectedDate < ctx.today ? daysBetween(order.expectedDate, ctx.today) : 0;
    return [{ id: order.id, tone: late ? 'danger' as const : undefined, values: {
      number: order.poNumber, date: order.date, supplier: supplierName(ctx.data, order.supplierId), item: item?.name ?? 'Unknown item',
      unit: item?.baseUnit ?? 'pcs', ordered: order.orderedQty, received: progress.netReceived, remaining: progress.remaining,
      value: r2(progress.remaining * order.unitPrice), expected: order.expectedDate, late: late || null,
      status: late ? 'overdue' : progress.netReceived > 0 ? 'partially_received' : 'open',
    } }];
  }).sort((a, b) => String(a.values.expected).localeCompare(String(b.values.expected)));
  const late = rows.filter(row => row.values.status === 'overdue');
  return {
    stats: [
      { label: 'Open orders', value: rows.length, format: 'count' },
      { label: 'Value still to receive', value: sum(rows.map(row => Number(row.values.value))), format: 'money' },
      { label: 'Late deliveries', value: late.length, format: 'count', tone: late.length ? 'danger' : undefined, detail: 'past the expected date' },
    ],
    columns: [
      { key: 'number', label: 'Order' }, { key: 'supplier', label: 'Supplier' }, { key: 'item', label: 'Material' },
      { key: 'ordered', label: 'Ordered', format: 'qty', unitKey: 'unit' }, { key: 'received', label: 'Received', format: 'qty', unitKey: 'unit' },
      { key: 'remaining', label: 'Remaining', format: 'qty', unitKey: 'unit' }, { key: 'value', label: 'Value', format: 'money' },
      { key: 'expected', label: 'Expected', format: 'date' }, { key: 'late', label: 'Days late', format: 'days' },
      { key: 'status', label: 'Status', format: 'status' },
    ],
    rows,
    totals: { value: sum(rows.map(row => Number(row.values.value))) },
    empty: 'Every purchase order has been received in full.',
  };
}

function supplierBillBalances(data: ErpSeedData) {
  const balances = new Map<string, number>();
  for (const lines of partyActivity(data, 'ap').values()) {
    for (const line of lines) if (line.invoiceId) balances.set(line.invoiceId, r2((balances.get(line.invoiceId) ?? 0) + line.amount));
  }
  return balances;
}

function purchaseRegister(ctx: ReportContext): ReportResult {
  const balances = supplierBillBalances(ctx.data);
  const rows = ctx.data.purchaseInvoices.filter(invoice => !invoice.reversal && within(invoice.date, ctx)).map(invoice => {
    // Rate corrections change what the bill is for, so the bill amount includes them; payments and credits are the rest.
    const amount = supplierBillTotal(ctx.data, invoice);
    const balance = Math.max(0, balances.get(invoice.id) ?? r2(amount - invoice.paidAmount));
    const overdue = balance > 0.004 && invoice.dueDate < ctx.today;
    return { id: invoice.id, tone: overdue ? 'danger' as const : undefined, values: {
      number: invoice.invoiceNumber, reference: invoice.supplierReference ?? null, date: invoice.date, supplier: supplierName(ctx.data, invoice.supplierId),
      amount, paid: r2(amount - balance), balance, due: invoice.dueDate,
      match: invoice.matchStatus, status: balance <= 0.004 ? 'paid' : overdue ? 'overdue' : balance < amount ? 'partial' : 'unpaid',
    } };
  }).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const overdue = rows.filter(row => row.values.status === 'overdue');
  return {
    stats: [
      { label: 'Billed', value: sum(rows.map(row => Number(row.values.amount))), format: 'money', detail: rows.length + ' supplier bills' },
      { label: 'Paid', value: sum(rows.map(row => Number(row.values.paid))), format: 'money' },
      { label: 'Still to pay', value: sum(rows.map(row => Number(row.values.balance))), format: 'money' },
      { label: 'Overdue', value: sum(overdue.map(row => Number(row.values.balance))), format: 'money', tone: overdue.length ? 'danger' : undefined,
        detail: overdue.length + ' bills past due' },
    ],
    columns: [
      { key: 'number', label: 'Bill' }, { key: 'reference', label: 'Supplier ref', muted: true }, { key: 'date', label: 'Date', format: 'date' },
      { key: 'supplier', label: 'Supplier' }, { key: 'amount', label: 'Amount', format: 'money' }, { key: 'paid', label: 'Paid', format: 'money' },
      { key: 'balance', label: 'Balance', format: 'money' }, { key: 'due', label: 'Due', format: 'date' },
      { key: 'match', label: 'Match', format: 'status' }, { key: 'status', label: 'Status', format: 'status' },
    ],
    rows,
    totals: { amount: sum(rows.map(row => Number(row.values.amount))), paid: sum(rows.map(row => Number(row.values.paid))),
      balance: sum(rows.map(row => Number(row.values.balance))) },
    empty: 'No supplier bills in this period.',
  };
}

function purchaseReturnsReport(ctx: ReportContext): ReportResult {
  const returns = purchaseReturnsIn(ctx);
  const rows = returns.map(entry => {
    const item = itemOf(ctx.data, entry.itemId);
    return { id: entry.id, values: { number: entry.number, date: entry.date, supplier: supplierName(ctx.data, entry.supplierId),
      item: item?.name ?? 'Unknown item', reference: entry.reference, qty: entry.quantity, unit: item?.baseUnit ?? 'pcs', credit: entry.credit, reason: entry.reason } };
  }).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  return {
    stats: [
      { label: 'Debit notes', value: rows.length, format: 'count' },
      { label: 'Credit from suppliers', value: sum(returns.map(entry => entry.credit)), format: 'money' },
      { label: 'Suppliers', value: new Set(returns.map(entry => entry.supplierId)).size, format: 'count' },
    ],
    columns: [
      { key: 'number', label: 'Debit note' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'supplier', label: 'Supplier' },
      { key: 'item', label: 'Material' }, { key: 'reference', label: 'Receipt', muted: true }, { key: 'qty', label: 'Qty', format: 'qty', unitKey: 'unit' },
      { key: 'credit', label: 'Credit', format: 'money' }, { key: 'reason', label: 'Reason', muted: true },
    ],
    rows,
    totals: { credit: sum(returns.map(entry => entry.credit)) },
    empty: 'No purchase returns in this period.',
  };
}

/* ---------- Expenses ---------- */

function accountTypes(data: ErpSeedData) {
  return new Map(data.accounts.map(account => [account.code, account.type]));
}

function expenseLines(ctx: ReportContext) {
  const types = accountTypes(ctx.data);
  const liquidity = new Map(ctx.data.accounts.map(account => [account.code, cashbookKind(account)]));
  return ctx.data.journalEntries.filter(entry => within(entry.date, ctx)).flatMap(entry => {
    const paid = entry.lines.find(line => line.credit > 0 && liquidity.get(line.accountCode));
    const via = paid ? (liquidity.get(paid.accountCode) === 'cash' ? 'Cash' : 'Bank') : entry.lines.some(line => line.accountCode.startsWith('2')) ? 'Payable' : 'Other';
    return entry.lines.filter(line => financialAccountType(types, line.accountCode) === 'Expense').map((line, index) => ({
      id: entry.id + ':' + index, date: entry.date, ref: entry.sourceRef || entry.entryNo, code: line.accountCode, account: line.accountName,
      description: entry.cashbook?.memo || entry.description, via, amount: r2(line.debit - line.credit),
    }));
  });
}

function expensesByHead(ctx: ReportContext): ReportResult {
  const lines = expenseLines(ctx);
  const rows = shareRows([...group(lines, line => line.code)].map(([code, own]) => ({ id: code, values: {
    code, account: ctx.data.accounts.find(account => account.code === code)?.name ?? own[0].account, entries: own.length,
    amount: sum(own.map(line => line.amount)),
  } })), 'amount');
  const total = sum(lines.map(line => line.amount));
  const months = monthsBetween(ctx.start, ctx.end).length;
  return {
    stats: [
      { label: 'Total expenses', value: total, format: 'money' },
      { label: 'Monthly average', value: months ? r2(total / months) : 0, format: 'money', detail: months + ' months' },
      { label: 'Largest head', value: rows[0] ? Number(rows[0].values.share) : 0, format: 'pct', detail: rows[0] ? String(rows[0].values.account) : 'No expenses' },
      { label: 'Expense heads used', value: rows.length, format: 'count' },
    ],
    columns: [
      { key: 'code', label: 'Code', muted: true }, { key: 'account', label: 'Expense head' }, { key: 'entries', label: 'Entries', format: 'count' },
      { key: 'amount', label: 'Amount', format: 'money' }, shareColumn,
    ],
    rows,
    totals: { entries: lines.length, amount: total },
    note: 'Built from posted journal entries on expense accounts, so cashbook payments and bills on credit are both included.',
    empty: 'No expenses posted in this period.',
  };
}

function expenseTrend(ctx: ReportContext): ReportResult {
  const lines = expenseLines(ctx);
  const heads = [...new Set(lines.map(line => line.code))].slice(0, 4);
  let previous: number | undefined;
  const rows = (lines.length ? monthsBetween(ctx.start, ctx.end) : []).map(month => {
    const own = lines.filter(line => line.date.startsWith(month));
    const amount = sum(own.map(line => line.amount));
    const change = previous === undefined || previous === 0 ? null : r1((amount - previous) / previous * 100);
    previous = amount;
    const values: Record<string, Cell> = { month: monthLabel(month), amount, change };
    for (const code of heads) values['h' + code] = sum(own.filter(line => line.code === code).map(line => line.amount));
    return { id: month, tone: change !== null && change > 20 ? 'warning' as const : undefined, values };
  });
  const total = sum(rows.map(row => Number(row.values.amount)));
  const totals: Record<string, Cell> = { amount: total };
  for (const code of heads) totals['h' + code] = sum(rows.map(row => Number(row.values['h' + code])));
  return {
    stats: [
      { label: 'Total expenses', value: total, format: 'money' },
      { label: 'Monthly average', value: rows.length ? r2(total / rows.length) : 0, format: 'money' },
      { label: 'Highest month', value: Math.max(0, ...rows.map(row => Number(row.values.amount))), format: 'money',
        detail: String([...rows].sort((a, b) => Number(b.values.amount) - Number(a.values.amount))[0]?.values.month ?? '') },
    ],
    columns: [
      { key: 'month', label: 'Month' },
      ...heads.map(code => ({ key: 'h' + code, label: ctx.data.accounts.find(account => account.code === code)?.name ?? code, format: 'money' as const })),
      { key: 'amount', label: 'Total', format: 'money' }, { key: 'change', label: 'vs last month', format: 'pct' },
    ],
    rows,
    totals,
    chart: { labelKey: 'month', valueKey: 'amount', format: 'money' },
    empty: 'No expenses posted in this period.',
    note: heads.length < new Set(lines.map(line => line.code)).size ? 'The four most used expense heads have their own column; the total includes all heads.' : undefined,
  };
}

function expenseRegister(ctx: ReportContext): ReportResult {
  const lines = expenseLines(ctx).sort((a, b) => b.date.localeCompare(a.date));
  const by = (via: string) => sum(lines.filter(line => line.via === via).map(line => line.amount));
  return {
    stats: [
      { label: 'Total expenses', value: sum(lines.map(line => line.amount)), format: 'money', detail: lines.length + ' entries' },
      { label: 'Paid in cash', value: by('Cash'), format: 'money' },
      { label: 'Paid from bank', value: by('Bank'), format: 'money' },
      { label: 'On credit', value: by('Payable'), format: 'money', detail: 'still to be paid' },
    ],
    columns: [
      { key: 'date', label: 'Date', format: 'date' }, { key: 'ref', label: 'Reference', muted: true }, { key: 'account', label: 'Expense head' },
      { key: 'description', label: 'Details' }, { key: 'via', label: 'Paid by' }, { key: 'amount', label: 'Amount', format: 'money' },
    ],
    rows: lines.map(line => ({ id: line.id, values: { date: line.date, ref: line.ref, account: line.account, description: line.description, via: line.via, amount: line.amount } })),
    totals: { amount: sum(lines.map(line => line.amount)) },
    empty: 'No expenses posted in this period.',
  };
}

const PAYEE_TYPES: Record<string, string> = { supplier: 'Supplier', thursday_theka: 'Piecework pay', expense: 'Expense' };

function paymentVouchers(ctx: ReportContext): ReportResult {
  const vouchers = ctx.data.payments.filter(voucher => within(voucher.date, ctx));
  const live = vouchers.filter(voucher => !voucher.reversal);
  const rows = vouchers.map(voucher => ({ id: voucher.id, values: {
    number: voucher.voucherNo, date: voucher.date, payee: voucher.payeeName, type: PAYEE_TYPES[voucher.payeeType] ?? voucher.payeeType,
    method: voucher.direct ? voucher.method + ' · ' + voucher.direct.partyName : voucher.method, linked: voucher.linkedRef || null, amount: voucher.amount,
    status: voucher.reversal ? 'reversed' : voucher.direct ? 'no_bank_entry' : voucher.reconciled ? 'matched' : 'pending',
  } })).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const by = (method: string) => sum(live.filter(voucher => voucher.method === method).map(voucher => voucher.amount));
  return {
    stats: [
      { label: 'Total paid', value: sum(live.map(voucher => voucher.amount)), format: 'money', detail: live.length + ' vouchers' },
      { label: 'Cash', value: by('Cash'), format: 'money' },
      { label: 'Bank transfer', value: by('Bank Transfer'), format: 'money' },
      { label: 'Cheque', value: by('Cheque'), format: 'money' },
      ...(by(PAID_BY_CUSTOMER) ? [{ label: 'Paid by customers', value: by(PAID_BY_CUSTOMER), format: 'money' as const, detail: 'No cash or bank used' }] : []),
    ],
    columns: [
      { key: 'number', label: 'Voucher' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'payee', label: 'Paid to' },
      { key: 'type', label: 'For', muted: true }, { key: 'method', label: 'Method' }, { key: 'linked', label: 'Against', muted: true },
      { key: 'amount', label: 'Amount', format: 'money' }, { key: 'status', label: 'Bank check', format: 'status' },
    ],
    rows,
    totals: { amount: sum(live.map(voucher => voucher.amount)) },
    note: 'Reversed vouchers are listed but left out of the totals.',
    empty: 'No payment vouchers in this period.',
  };
}

/* ---------- Financial statements ---------- */

const debitNormal = (type: AccountHead['type']) => type === 'Asset' || type === 'COGS' || type === 'Expense';

function balanceAt(data: ErpSeedData, account: AccountHead, end: string) {
  return r2(controlBalanceAt(data, account.code, end, debitNormal(account.type) ? 'debit' : 'credit') / 100);
}

export function balanceSheet(data: ErpSeedData, end: string) {
  const balances = data.accounts.map(account => ({ account, balance: balanceAt(data, account, end) }));
  const total = (type: AccountHead['type']) => sum(balances.filter(row => row.account.type === type).map(row => row.balance));
  const assets = total('Asset');
  const liabilities = total('Liability');
  const equity = total('Equity');
  const profit = r2(total('Revenue') - total('COGS') - total('Expense'));
  const difference = r2(assets - liabilities - equity - profit);
  return { balances, assets, liabilities, equity, profit, difference };
}

function balanceSheetReport(ctx: ReportContext): ReportResult {
  const sheet = balanceSheet(ctx.data, ctx.end);
  const rows: ReportRow[] = [];
  const section = (title: string, type: AccountHead['type'], subtotal: number, extra: ReportRow[] = []) => {
    rows.push({ id: 'g-' + type, kind: 'group', values: { account: title } });
    for (const { account, balance } of sheet.balances.filter(row => row.account.type === type && Math.abs(row.balance) > 0.004)) {
      rows.push({ id: account.code, values: { code: account.code, account: account.name, amount: balance } });
    }
    rows.push(...extra);
    rows.push({ id: 's-' + type, kind: 'subtotal', values: { code: '', account: 'Total ' + title.toLowerCase(), amount: subtotal } });
  };
  section('Assets', 'Asset', sheet.assets);
  section('Liabilities', 'Liability', sheet.liabilities);
  const extra: ReportRow[] = [{ id: 'profit', values: { code: '', account: 'Profit to date (not yet closed to capital)', amount: sheet.profit } }];
  if (Math.abs(sheet.difference) > 0.004) {
    extra.push({ id: 'difference', tone: 'warning', values: { code: '', account: 'Difference in opening balances', amount: sheet.difference } });
  }
  section('Equity', 'Equity', r2(sheet.equity + sheet.profit + sheet.difference), extra);
  return {
    stats: [
      { label: 'Total assets', value: sheet.assets, format: 'money' },
      { label: 'Total liabilities', value: sheet.liabilities, format: 'money' },
      { label: 'Owner equity', value: r2(sheet.equity + sheet.profit), format: 'money', detail: 'capital plus profit to date' },
      Math.abs(sheet.difference) > 0.004
        ? { label: 'Out of balance', value: sheet.difference, format: 'money', tone: 'warning', detail: 'opening balances do not agree' }
        : { label: 'Books balance', value: 'Yes', tone: 'success', detail: 'assets = liabilities + equity' },
    ],
    columns: [{ key: 'code', label: 'Code', muted: true }, { key: 'account', label: 'Account' }, { key: 'amount', label: 'Amount', format: 'money' }],
    rows,
    note: Math.abs(sheet.difference) > 0.004
      ? 'The opening account balances entered before the ERP do not balance. Correct them in the chart of accounts to remove the difference.'
      : undefined,
  };
}

function trialBalance(ctx: ReportContext): ReportResult {
  const rows = ctx.data.accounts.map(account => {
    const balance = balanceAt(ctx.data, account, ctx.end);
    const signed = debitNormal(account.type) ? balance : -balance;
    return { id: account.code, values: { code: account.code, account: account.name, type: account.type,
      debit: signed > 0 ? r2(signed) : null, credit: signed < 0 ? r2(-signed) : null } };
  }).filter(row => row.values.debit !== null || row.values.credit !== null);
  const debit = sum(rows.map(row => Number(row.values.debit ?? 0)));
  const credit = sum(rows.map(row => Number(row.values.credit ?? 0)));
  const difference = r2(debit - credit);
  return {
    stats: [
      { label: 'Total debits', value: debit, format: 'money' },
      { label: 'Total credits', value: credit, format: 'money' },
      Math.abs(difference) > 0.004
        ? { label: 'Difference', value: difference, format: 'money', tone: 'warning', detail: 'from opening balances' }
        : { label: 'Difference', value: 0, format: 'money', tone: 'success', detail: 'debits equal credits' },
    ],
    columns: [
      { key: 'code', label: 'Code', muted: true }, { key: 'account', label: 'Account' }, { key: 'type', label: 'Type', muted: true },
      { key: 'debit', label: 'Debit', format: 'money' }, { key: 'credit', label: 'Credit', format: 'money' },
    ],
    rows,
    totals: { debit, credit },
  };
}

const CASH_CATEGORY: Record<string, string> = {
  sales: 'Cash sales', receipt: 'Customer receipts and parchis', purchasing: 'Supplier payments', payroll: 'Wages and piecework',
  expense: 'Expenses', adjustment: 'Adjustments and transfers', production: 'Production', cogs: 'Cost postings',
};

function cashFlow(ctx: ReportContext): ReportResult {
  const cashAccounts = ctx.data.accounts.filter(account => cashbookKind(account));
  const codes = new Set(cashAccounts.map(account => account.code));
  const opening = sum(cashAccounts.map(account => balanceAt(ctx.data, account, shiftDate(ctx.start, -1))));
  const closing = sum(cashAccounts.map(account => balanceAt(ctx.data, account, ctx.end)));
  const flows = new Map<string, { in: number; out: number; count: number }>();
  for (const entry of ctx.data.journalEntries) {
    if (!within(entry.date, ctx)) continue;
    const cashLines = entry.lines.filter(line => codes.has(line.accountCode));
    const others = entry.lines.filter(line => !codes.has(line.accountCode));
    if (!cashLines.length || !others.length) continue; // transfers between cash and bank are not a flow
    const net = cashLines.reduce((total, line) => total + line.debit - line.credit, 0);
    const label = entry.cashbook ? (entry.cashbook.kind === 'receipt' ? 'Other money received' : 'Other payments')
      : CASH_CATEGORY[entry.category] ?? 'Other';
    const row = flows.get(label) ?? { in: 0, out: 0, count: 0 };
    if (net > 0) row.in += net; else row.out -= net;
    row.count += 1;
    flows.set(label, row);
  }
  const rows = [...flows].map(([label, flow]) => ({ id: label, values: { source: label, entries: flow.count,
    in: r2(flow.in) || null, out: r2(flow.out) || null, net: r2(flow.in - flow.out) } }))
    .sort((a, b) => Number(b.values.net) - Number(a.values.net));
  const moneyIn = sum(rows.map(row => Number(row.values.in ?? 0)));
  const moneyOut = sum(rows.map(row => Number(row.values.out ?? 0)));
  return {
    stats: [
      { label: 'Opening cash and bank', value: opening, format: 'money' },
      { label: 'Money in', value: moneyIn, format: 'money', tone: 'success' },
      { label: 'Money out', value: moneyOut, format: 'money' },
      { label: 'Closing cash and bank', value: closing, format: 'money', detail: (closing - opening >= 0 ? 'up ' : 'down ') + Math.abs(r2(closing - opening)).toLocaleString('en-PK') },
    ],
    columns: [
      { key: 'source', label: 'Where it came from or went' }, { key: 'entries', label: 'Entries', format: 'count' },
      { key: 'in', label: 'Money in', format: 'money' }, { key: 'out', label: 'Money out', format: 'money' }, { key: 'net', label: 'Net', format: 'money' },
    ],
    rows,
    totals: { entries: sum(rows.map(row => Number(row.values.entries))), in: moneyIn, out: moneyOut, net: r2(moneyIn - moneyOut) },
    note: 'Covers ' + cashAccounts.map(account => account.name).join(' and ') + '. Moving money between cash and bank is not counted as a flow.',
    empty: 'No cash or bank movement in this period.',
  };
}

/* ---------- Receivables & payables ---------- */

function customerBalances(ctx: ReportContext): ReportResult {
  const overdueBy = new Map<string, number>();
  for (const invoice of postedSales(ctx.data)) {
    if (invoice.dueDate >= ctx.today) continue;
    const balance = invoiceBalance(ctx.data, invoice);
    if (balance > 0.004) overdueBy.set(invoice.dealerId, r2((overdueBy.get(invoice.dealerId) ?? 0) + balance));
  }
  const lastReceipt = new Map<string, string>();
  for (const receipt of ctx.data.customerReceipts) {
    if (receipt.reversal) continue;
    if ((lastReceipt.get(receipt.dealerId) ?? '') < receipt.date) lastReceipt.set(receipt.dealerId, receipt.date);
  }
  const rows = ctx.data.dealers.map(dealer => {
    const balance = dealer.outstandingBalance;
    const overLimit = dealer.creditLimit > 0 && balance > dealer.creditLimit;
    const overdue = overdueBy.get(dealer.id) ?? 0;
    return { id: dealer.id, tone: overLimit ? 'danger' as const : overdue > 0 ? 'warning' as const : undefined, values: {
      code: dealer.code, customer: dealer.name, city: dealer.city, limit: dealer.creditLimit, balance,
      available: dealer.creditLimit ? r2(dealer.creditLimit - balance) : null, used: dealer.creditLimit ? pct(balance, dealer.creditLimit) : null,
      overdue: overdue || null, lastReceipt: lastReceipt.get(dealer.id) ?? null,
    } };
  }).sort((a, b) => Number(b.values.balance) - Number(a.values.balance));
  const over = rows.filter(row => row.tone === 'danger');
  return {
    stats: [
      { label: 'Owed by customers', value: sum(rows.map(row => Math.max(0, Number(row.values.balance)))), format: 'money' },
      { label: 'Overdue', value: sum(rows.map(row => Number(row.values.overdue ?? 0))), format: 'money', tone: 'danger' },
      { label: 'Over credit limit', value: over.length, format: 'count', tone: over.length ? 'danger' : undefined, detail: 'customers' },
      { label: 'Advances held', value: sum(rows.map(row => Math.max(0, -Number(row.values.balance)))), format: 'money', detail: 'paid before billing' },
    ],
    columns: [
      { key: 'code', label: 'Code', muted: true }, { key: 'customer', label: 'Customer' }, { key: 'city', label: 'City', muted: true },
      { key: 'limit', label: 'Credit limit', format: 'money' }, { key: 'balance', label: 'Balance', format: 'money' },
      { key: 'used', label: 'Limit used', format: 'pct' }, { key: 'available', label: 'Available', format: 'money' },
      { key: 'overdue', label: 'Overdue', format: 'money' }, { key: 'lastReceipt', label: 'Last payment', format: 'date' },
    ],
    rows,
    totals: { balance: sum(rows.map(row => Number(row.values.balance))), overdue: sum(rows.map(row => Number(row.values.overdue ?? 0))) },
    note: 'Red rows are over their credit limit; amber rows have overdue invoices.',
    empty: 'No customers yet.',
  };
}

function supplierBalances(ctx: ReportContext): ReportResult {
  const balances = supplierBillBalances(ctx.data);
  const rows = ctx.data.suppliers.map(supplier => {
    const bills = ctx.data.purchaseInvoices.filter(invoice => invoice.supplierId === supplier.id && !invoice.reversal);
    const open = bills.filter(invoice => (balances.get(invoice.id) ?? 0) > 0.004);
    const overdue = sum(open.filter(invoice => invoice.dueDate < ctx.today).map(invoice => balances.get(invoice.id) ?? 0));
    const nextDue = open.map(invoice => invoice.dueDate).filter(date => date >= ctx.today).sort()[0] ?? null;
    return { id: supplier.id, tone: overdue > 0 ? 'danger' as const : undefined, values: {
      code: supplier.code, supplier: supplier.name, terms: supplier.paymentTermsDays, balance: supplier.payableBalance,
      openBills: open.length, overdue: overdue || null, nextDue,
    } };
  }).sort((a, b) => Number(b.values.balance) - Number(a.values.balance));
  return {
    stats: [
      { label: 'Owed to suppliers', value: sum(rows.map(row => Math.max(0, Number(row.values.balance)))), format: 'money' },
      { label: 'Overdue', value: sum(rows.map(row => Number(row.values.overdue ?? 0))), format: 'money', tone: 'danger' },
      { label: 'Open bills', value: sum(rows.map(row => Number(row.values.openBills))), format: 'count' },
      { label: 'Advances paid', value: sum(rows.map(row => Math.max(0, -Number(row.values.balance)))), format: 'money' },
    ],
    columns: [
      { key: 'code', label: 'Code', muted: true }, { key: 'supplier', label: 'Supplier' }, { key: 'terms', label: 'Terms (days)', format: 'count' },
      { key: 'openBills', label: 'Open bills', format: 'count' }, { key: 'balance', label: 'Balance', format: 'money' },
      { key: 'overdue', label: 'Overdue', format: 'money' }, { key: 'nextDue', label: 'Next due', format: 'date' },
    ],
    rows,
    totals: { openBills: sum(rows.map(row => Number(row.values.openBills))), balance: sum(rows.map(row => Number(row.values.balance))),
      overdue: sum(rows.map(row => Number(row.values.overdue ?? 0))) },
    empty: 'No suppliers yet.',
  };
}

function collections(ctx: ReportContext): ReportResult {
  const receipts = ctx.data.customerReceipts.filter(receipt => !receipt.reversal && within(receipt.date, ctx))
    .sort((a, b) => b.date.localeCompare(a.date));
  const by = (method: string) => sum(receipts.filter(receipt => receipt.method === method).map(receipt => receipt.amount));
  return {
    stats: [
      { label: 'Collected', value: sum(receipts.map(receipt => receipt.amount)), format: 'money', detail: receipts.length + ' receipts' },
      { label: 'Cash', value: by('Cash'), format: 'money' },
      { label: 'Bank transfer', value: by('Bank Transfer'), format: 'money' },
      { label: 'Cheque', value: by('Cheque'), format: 'money' },
      ...(by(PAID_TO_SUPPLIER) ? [{ label: 'Paid to suppliers', value: by(PAID_TO_SUPPLIER), format: 'money' as const, detail: 'Did not reach our cash or bank' }] : []),
    ],
    columns: [
      { key: 'date', label: 'Date', format: 'date' }, { key: 'number', label: 'Receipt' }, { key: 'customer', label: 'Customer' },
      { key: 'invoice', label: 'Against', muted: true }, { key: 'method', label: 'Method' }, { key: 'reference', label: 'Reference', muted: true },
      { key: 'amount', label: 'Amount', format: 'money' },
    ],
    rows: receipts.map(receipt => ({ id: receipt.id, values: { date: receipt.date, number: receipt.receiptNumber,
      customer: dealerName(ctx.data, receipt.dealerId), invoice: receipt.invoiceNumber || null, method: receipt.direct ? receipt.method + ' · ' + receipt.direct.partyName : receipt.method,
      reference: receipt.reference || null, amount: receipt.amount } })),
    totals: { amount: sum(receipts.map(receipt => receipt.amount)) },
    note: 'Parchi settlements are listed in the Parchi report.',
    empty: 'No customer payments in this period.',
  };
}

/* ---------- Stock ---------- */

const QUALITY = new Set(['quality_hold', 'quality_release']);

function stockSummary(ctx: ReportContext): ReportResult {
  const opening = stockReconciliation(ctx.data, shiftDate(ctx.start, -1)).rows;
  const closing = stockReconciliation(ctx.data, ctx.end).rows;
  const moves = ctx.data.stockMovements.filter(move => !QUALITY.has(move.sourceType) && within(move.date, ctx));
  const rows = ctx.data.items.map(item => {
    const own = moves.filter(move => move.itemId === item.id);
    const unit = item.baseUnit;
    const inQty = roundQuantity(own.filter(move => move.direction === 'in').reduce((total, move) => total + move.quantity, 0), unit);
    const outQty = roundQuantity(own.filter(move => move.direction === 'out').reduce((total, move) => total + move.quantity, 0), unit);
    const start = opening.get(item.id);
    const end = closing.get(item.id);
    return { id: item.id, values: { sku: item.sku, item: item.name, category: item.category, unit,
      opening: start?.quantity ?? 0, in: inQty, out: outQty, closing: end?.quantity ?? 0, value: r2((end?.value ?? 0) / 100) } };
  }).filter(row => row.values.opening || row.values.in || row.values.out || row.values.closing);
  return {
    stats: [
      { label: 'Opening stock value', value: r2([...opening.values()].reduce((total, row) => total + row.value, 0) / 100), format: 'money' },
      { label: 'Closing stock value', value: sum(rows.map(row => Number(row.values.value))), format: 'money' },
      { label: 'Items moved', value: rows.filter(row => row.values.in || row.values.out).length, format: 'count' },
    ],
    columns: [
      { key: 'sku', label: 'Code', muted: true }, { key: 'item', label: 'Item' }, { key: 'category', label: 'Category', muted: true },
      { key: 'opening', label: 'Opening', format: 'qty', unitKey: 'unit' }, { key: 'in', label: 'In', format: 'qty', unitKey: 'unit' },
      { key: 'out', label: 'Out', format: 'qty', unitKey: 'unit' }, { key: 'closing', label: 'Closing', format: 'qty', unitKey: 'unit' },
      { key: 'value', label: 'Closing value', format: 'money' },
    ],
    rows,
    totals: { value: sum(rows.map(row => Number(row.values.value))) },
    empty: 'No stock on hand or moved in this period.',
  };
}

function reorderReport(ctx: ReportContext): ReportResult {
  const rows = ctx.data.items.filter(item => item.status === 'active' && item.reorderLevel > 0 && availableStock(item) <= item.reorderLevel).map(item => {
    const unit = item.baseUnit;
    const onOrder = roundQuantity(ctx.data.purchaseOrders.filter(order => order.itemId === item.id)
      .reduce((total, order) => total + orderProgress(ctx.data, order).remaining, 0), unit);
    const available = availableStock(item);
    const shortfall = roundQuantity(item.reorderLevel - available, unit);
    const needed = Math.max(0, roundQuantity(shortfall - onOrder, unit));
    return { id: item.id, tone: available <= 0 ? 'danger' as const : needed > 0 ? 'warning' as const : undefined, values: {
      sku: item.sku, item: item.name, unit, available, reorder: item.reorderLevel, shortfall, onOrder, needed,
      status: available <= 0 ? 'out_of_stock' : 'low_stock',
    } };
  }).sort((a, b) => Number(a.values.available) - Number(b.values.available));
  return {
    stats: [
      { label: 'Items to reorder', value: rows.length, format: 'count', tone: rows.length ? 'warning' : 'success' },
      { label: 'Out of stock', value: rows.filter(row => row.values.status === 'out_of_stock').length, format: 'count', tone: 'danger' },
      { label: 'Not yet ordered', value: rows.filter(row => Number(row.values.needed) > 0).length, format: 'count', detail: 'items with no open order covering the gap' },
    ],
    columns: [
      { key: 'sku', label: 'Code', muted: true }, { key: 'item', label: 'Item' },
      { key: 'available', label: 'Available', format: 'qty', unitKey: 'unit' }, { key: 'reorder', label: 'Reorder level', format: 'qty', unitKey: 'unit' },
      { key: 'shortfall', label: 'Short by', format: 'qty', unitKey: 'unit' }, { key: 'onOrder', label: 'On order', format: 'qty', unitKey: 'unit' },
      { key: 'needed', label: 'Still to order', format: 'qty', unitKey: 'unit' }, { key: 'status', label: 'Status', format: 'status' },
    ],
    rows,
    note: 'Available stock excludes quantities on quality hold.',
    empty: 'Every item is above its reorder level.',
  };
}

const AGE_BUCKETS = [
  { id: 'fresh', label: '0–30 days', max: 30 },
  { id: 'month', label: '31–60 days', max: 60 },
  { id: 'quarter', label: '61–90 days', max: 90 },
  { id: 'old', label: 'Over 90 days', max: Infinity },
] as const;

function stockAgeing(ctx: ReportContext): ReportResult {
  const rows = ctx.data.items.filter(item => item.onHand > 0).map(item => {
    const moves = ctx.data.stockMovements.filter(move => move.itemId === item.id && !QUALITY.has(move.sourceType) && move.date <= ctx.today);
    const lastIn = moves.filter(move => move.direction === 'in').map(move => move.date).sort().at(-1) ?? null;
    const lastOut = moves.filter(move => move.direction === 'out').map(move => move.date).sort().at(-1) ?? null;
    const since = lastOut ?? lastIn;
    const idle = since ? daysBetween(since, ctx.today) : null;
    const bucket = idle === null ? AGE_BUCKETS[3] : AGE_BUCKETS.find(entry => idle <= entry.max)!;
    return { id: item.id, tone: bucket.id === 'old' ? 'danger' as const : bucket.id === 'quarter' ? 'warning' as const : undefined, values: {
      sku: item.sku, item: item.name, unit: item.baseUnit, qty: item.onHand, value: r2(inventoryValue(item)),
      lastIn, lastOut, idle, bucket: bucket.label,
    } };
  }).sort((a, b) => Number(b.values.idle ?? 9999) - Number(a.values.idle ?? 9999));
  const stats: ReportStat[] = AGE_BUCKETS.map(bucket => {
    const own = rows.filter(row => row.values.bucket === bucket.label);
    return { label: 'Idle ' + bucket.label, value: sum(own.map(row => Number(row.values.value))), format: 'money' as const,
      tone: bucket.id === 'old' && own.length ? 'danger' as const : undefined, detail: own.length + (own.length === 1 ? ' item' : ' items') };
  });
  return {
    stats,
    columns: [
      { key: 'sku', label: 'Code', muted: true }, { key: 'item', label: 'Item' }, { key: 'qty', label: 'On hand', format: 'qty', unitKey: 'unit' },
      { key: 'value', label: 'Value', format: 'money' }, { key: 'lastIn', label: 'Last received', format: 'date' },
      { key: 'lastOut', label: 'Last used or sold', format: 'date' }, { key: 'idle', label: 'Days idle', format: 'days' },
      { key: 'bucket', label: 'Age band' },
    ],
    rows,
    totals: { value: sum(rows.map(row => Number(row.values.value))) },
    note: 'Days idle counts from the last time the item was used or sold (or received, if it never left the store).',
    empty: 'No stock on hand.',
  };
}

const SOURCE_LABEL: Record<string, string> = {
  goods_receipt: 'Goods received', purchase_return: 'Returned to supplier', motor_winding: 'Sub-assembly', fan_assembly: 'Final assembly',
  sales_invoice: 'Sold', sales_return: 'Customer return', quality_hold: 'Quality hold', quality_release: 'Quality release', scrap_adjustment: 'Scrap / adjustment',
};

function stockLedger(ctx: ReportContext): ReportResult {
  const moves = ctx.data.stockMovements.filter(move => within(move.date, ctx)).sort((a, b) => a.date.localeCompare(b.date));
  const rows: ReportRow[] = moves.map(move => {
    const item = itemOf(ctx.data, move.itemId);
    return { id: move.id, values: { date: move.date, item: item?.name ?? 'Unknown item', source: SOURCE_LABEL[move.sourceType] ?? move.sourceType,
      ref: move.sourceRef, unit: move.unit, in: move.direction === 'in' ? move.quantity : null, out: move.direction === 'out' ? move.quantity : null,
      rate: move.unitCost, value: move.direction === 'in' ? move.totalValue : -move.totalValue } };
  });
  // One row per correction, item and date. Restated corrections sit on the date of the stock entries they changed. The
  // receipt side and the issue side stay apart, so value in and value out read as if the rate had been right.
  const totals = new Map<string, { id: string; date: string; itemId: string; ref: string; in: number; out: number }>();
  for (const { note, move, cost, date } of costChangeEntries(ctx.data)) {
    if (!within(date, ctx) || QUALITY.has(move.sourceType)) continue;
    const key = note.id + '-' + move.itemId + '-' + date;
    const total = totals.get(key) ?? { id: key, date, itemId: move.itemId, ref: note.number, in: 0, out: 0 };
    total[move.direction] += costTotal(cost);
    totals.set(key, total);
  }
  const corrections = [...totals.values()].filter(total => total.in || total.out)
    .map(total => ({ ...total, in: total.in / 100, out: total.out / 100, value: (total.in - total.out) / 100 }));
  for (const entry of corrections) {
    const item = itemOf(ctx.data, entry.itemId);
    rows.push({ id: entry.id, values: { date: entry.date, item: item?.name ?? 'Unknown item', source: 'Cost correction', ref: entry.ref,
      unit: item?.baseUnit ?? 'pcs', in: null, out: null, rate: null, value: entry.value } });
  }
  rows.sort((a, b) => String(a.values.date).localeCompare(String(b.values.date)));
  const valued = moves.filter(move => !QUALITY.has(move.sourceType));
  const correctionIn = sum(corrections.map(entry => entry.in));
  const correctionOut = sum(corrections.map(entry => entry.out));
  return {
    stats: [
      { label: 'Movements', value: moves.length, format: 'count' },
      { label: 'Value in', value: r2(sum(valued.filter(move => move.direction === 'in').map(move => move.totalValue)) + correctionIn), format: 'money' },
      { label: 'Value out', value: r2(sum(valued.filter(move => move.direction === 'out').map(move => move.totalValue)) + correctionOut), format: 'money' },
    ],
    columns: [
      { key: 'date', label: 'Date', format: 'date' }, { key: 'item', label: 'Item' }, { key: 'source', label: 'Movement' },
      { key: 'ref', label: 'Reference', muted: true }, { key: 'in', label: 'In', format: 'qty', unitKey: 'unit' },
      { key: 'out', label: 'Out', format: 'qty', unitKey: 'unit' }, { key: 'rate', label: 'Rate', format: 'money' },
      { key: 'value', label: 'Value', format: 'money' },
    ],
    rows,
    note: 'Search by item name to see one item’s full movement history.',
    empty: 'No stock movements in this period.',
  };
}

/* ---------- Production ---------- */

function runsIn(ctx: ReportContext) {
  return ctx.data.productionRuns.filter(run => run.status === 'posted' && within(run.date, ctx));
}

const STAGE = { winding: 'Sub-assembly', assembly: 'Final assembly' } as const;

function productionSummary(ctx: ReportContext): ReportResult {
  const runs = runsIn(ctx);
  const rows = [...group(runs, run => run.outputItemId)].map(([id, own]) => {
    const good = own.reduce((total, run) => total + run.goodQty, 0);
    const reject = own.reduce((total, run) => total + run.rejectQty, 0);
    const yieldPct = pct(good, good + reject);
    return { id, tone: yieldPct < 95 ? 'warning' as const : undefined, values: {
      item: itemOf(ctx.data, id)?.name ?? 'Unknown item', stage: STAGE[own[0].stage], batches: own.length,
      planned: own.reduce((total, run) => total + run.plannedQty, 0), good, reject, yield: yieldPct,
    } };
  }).sort((a, b) => String(a.values.stage).localeCompare(String(b.values.stage)) || Number(b.values.good) - Number(a.values.good));
  const total = (stage: 'winding' | 'assembly') => runs.filter(run => run.stage === stage).reduce((sum, run) => sum + run.goodQty, 0);
  const good = runs.reduce((sum, run) => sum + run.goodQty, 0);
  const reject = runs.reduce((sum, run) => sum + run.rejectQty, 0);
  return {
    stats: [
      { label: 'Motors wound', value: total('winding'), format: 'count' },
      { label: 'Products assembled', value: total('assembly'), format: 'count' },
      { label: 'First-pass yield', value: pct(good, good + reject), format: 'pct', tone: pct(good, good + reject) < 95 ? 'warning' : 'success', detail: reject + ' rejected' },
      { label: 'Posted batches', value: runs.length, format: 'count' },
    ],
    columns: [
      { key: 'item', label: 'Output' }, { key: 'stage', label: 'Stage', muted: true }, { key: 'batches', label: 'Batches', format: 'count' },
      { key: 'planned', label: 'Planned', format: 'count' }, { key: 'good', label: 'Good', format: 'count' },
      { key: 'reject', label: 'Rejected', format: 'count' }, { key: 'yield', label: 'Yield', format: 'pct' },
    ],
    rows,
    totals: { batches: runs.length, planned: runs.reduce((sum, run) => sum + run.plannedQty, 0), good, reject, yield: pct(good, good + reject) },
    note: 'Yield is good units out of good plus rejected units. Rows below 95% are marked.',
    empty: 'No posted production in this period.',
  };
}

function copperVariance(ctx: ReportContext): ReportResult {
  const tolerance = Number(ctx.data.factoryDetails?.copperTolerance ?? 2.5) || 2.5;
  const runs = runsIn(ctx).filter(run => run.stage === 'winding' && run.plannedCopperKg !== undefined && run.actualCopperKg !== undefined);
  const rows = runs.map(run => {
    const planned = run.plannedCopperKg ?? 0;
    const actual = run.actualCopperKg ?? 0;
    const variance = roundQuantity(actual - planned, 'kg');
    const variancePct = pct(variance, planned);
    const over = variancePct > tolerance;
    return { id: run.id, tone: over ? 'danger' as const : undefined, values: {
      batch: run.batchNumber, date: run.date, crew: run.crewName, motor: itemOf(ctx.data, run.outputItemId)?.name ?? 'Unknown motor',
      good: run.goodQty, unit: 'kg', planned, actual, variance, variancePct, perMotor: run.goodQty ? roundQuantity(actual / run.goodQty, 'kg') : null,
      status: over ? 'variance_review' : 'matched', reason: run.varianceReason ?? null,
    } };
  }).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const planned = roundQuantity(runs.reduce((total, run) => total + (run.plannedCopperKg ?? 0), 0), 'kg');
  const actual = roundQuantity(runs.reduce((total, run) => total + (run.actualCopperKg ?? 0), 0), 'kg');
  const over = rows.filter(row => row.tone === 'danger').length;
  return {
    stats: [
      { label: 'Copper planned', value: planned + ' kg' },
      { label: 'Copper used', value: actual + ' kg' },
      { label: 'Variance', value: pct(actual - planned, planned), format: 'pct', tone: pct(actual - planned, planned) > tolerance ? 'danger' : 'success',
        detail: roundQuantity(actual - planned, 'kg') + ' kg against recipe' },
      { label: 'Batches over tolerance', value: over, format: 'count', tone: over ? 'danger' : undefined, detail: 'tolerance ' + tolerance + '%' },
    ],
    columns: [
      { key: 'batch', label: 'Batch' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'crew', label: 'Crew' },
      { key: 'motor', label: 'Motor', muted: true }, { key: 'good', label: 'Motors', format: 'count' },
      { key: 'planned', label: 'Recipe', format: 'qty', unitKey: 'unit' }, { key: 'actual', label: 'Used', format: 'qty', unitKey: 'unit' },
      { key: 'variance', label: 'Variance', format: 'qty', unitKey: 'unit' }, { key: 'variancePct', label: 'Variance %', format: 'pct' },
      { key: 'status', label: 'Check', format: 'status' }, { key: 'reason', label: 'Reason', muted: true },
    ],
    rows,
    note: 'The copper tolerance comes from Settings → Factory setup.',
    empty: 'No posted sub-assembly batches in this period.',
  };
}

function materialUsage(ctx: ReportContext): ReportResult {
  const lines = runsIn(ctx).flatMap(run => run.consumptionLines);
  const rows = [...group(lines, line => line.itemId)].map(([id, own]) => {
    const item = itemOf(ctx.data, id);
    const unit = item?.baseUnit ?? own[0].unit;
    const standard = roundQuantity(own.reduce((total, line) => total + line.proposedQty, 0), unit);
    const used = roundQuantity(own.reduce((total, line) => total + line.actualQty + line.extraRejectedQty, 0), unit);
    const variance = roundQuantity(used - standard, unit);
    const variancePct = pct(variance, standard);
    return { id, tone: variancePct > 5 ? 'danger' as const : variancePct > 0 ? 'warning' as const : undefined, values: {
      item: item?.name ?? 'Unknown item', unit, standard, used, rejected: roundQuantity(own.reduce((total, line) => total + line.extraRejectedQty, 0), unit),
      variance, variancePct } };
  }).sort((a, b) => Number(b.values.variancePct) - Number(a.values.variancePct));
  const over = rows.filter(row => Number(row.values.variance) > 0).length;
  return {
    stats: [
      { label: 'Materials used', value: rows.length, format: 'count' },
      { label: 'Used more than recipe', value: over, format: 'count', tone: over ? 'warning' : 'success' },
      { label: 'Used less than recipe', value: rows.filter(row => Number(row.values.variance) < 0).length, format: 'count' },
    ],
    columns: [
      { key: 'item', label: 'Material' }, { key: 'standard', label: 'Recipe qty', format: 'qty', unitKey: 'unit' },
      { key: 'used', label: 'Actually used', format: 'qty', unitKey: 'unit' }, { key: 'rejected', label: 'Spoiled', format: 'qty', unitKey: 'unit' },
      { key: 'variance', label: 'Variance', format: 'qty', unitKey: 'unit' }, { key: 'variancePct', label: 'Variance %', format: 'pct' },
    ],
    rows,
    note: 'Recipe quantity is what the bill of materials allows for the good output; actual includes spoiled material.',
    empty: 'No posted production in this period.',
  };
}

function crewPerformance(ctx: ReportContext): ReportResult {
  const runs = runsIn(ctx);
  const rows = [...group(runs, run => run.crewId)].map(([id, own]) => {
    const good = own.reduce((total, run) => total + run.goodQty, 0);
    const reject = own.reduce((total, run) => total + run.rejectQty, 0);
    const rate = pct(reject, good + reject);
    return { id, tone: rate > 5 ? 'warning' as const : undefined, values: {
      crew: own[0].crewName, stage: [...new Set(own.map(run => STAGE[run.stage]))].join(', '), batches: own.length,
      days: new Set(own.map(run => run.date)).size, good, reject, rejectRate: rate,
      perDay: r1(good / Math.max(1, new Set(own.map(run => run.date)).size)),
    } };
  }).sort((a, b) => Number(b.values.good) - Number(a.values.good));
  return {
    stats: [
      { label: 'Crews working', value: rows.length, format: 'count' },
      { label: 'Good units', value: sum(rows.map(row => Number(row.values.good))), format: 'count' },
      { label: 'Best output', value: rows[0] ? Number(rows[0].values.good) : 0, format: 'count', detail: rows[0] ? String(rows[0].values.crew) : '' },
    ],
    columns: [
      { key: 'crew', label: 'Crew' }, { key: 'stage', label: 'Work', muted: true }, { key: 'batches', label: 'Batches', format: 'count' },
      { key: 'days', label: 'Days worked', format: 'count' }, { key: 'good', label: 'Good units', format: 'count' },
      { key: 'perDay', label: 'Per day', format: 'count' }, { key: 'reject', label: 'Rejected', format: 'count' },
      { key: 'rejectRate', label: 'Reject rate', format: 'pct' },
    ],
    rows,
    totals: { batches: runs.length, good: sum(rows.map(row => Number(row.values.good))), reject: sum(rows.map(row => Number(row.values.reject))) },
    empty: 'No posted production in this period.',
  };
}

function productionCost(ctx: ReportContext): ReportResult {
  const runs = runsIn(ctx);
  const rows = [...group(runs, run => run.outputItemId)].map(([id, own]) => {
    const good = own.reduce((total, run) => total + run.goodQty, 0);
    // After a purchase or labour cost correction the batch's output carries the corrected cost.
    const labour = sum(own.map(run => batchLaborCost(ctx.data, run).total));
    const scrap = sum(own.map(run => run.scrapCredit));
    const material = sum(own.map(run => {
      const output = ctx.data.stockMovements.find(move => move.sourceRef === run.batchNumber && move.direction === 'in' && move.itemId === run.outputItemId);
      if (!output?.cost) return run.materialCost;
      return r2(costTotal(adjustedMovementCost(ctx.data, output)) / 100 - batchLaborCost(ctx.data, run).total + run.scrapCredit);
    }));
    const total = r2(material + labour - scrap);
    return { id, values: { item: itemOf(ctx.data, id)?.name ?? 'Unknown item', stage: STAGE[own[0].stage], good, material, labour, scrap, total,
      unit: good ? r2(total / good) : 0 } };
  }).sort((a, b) => String(a.values.stage).localeCompare(String(b.values.stage)) || Number(b.values.total) - Number(a.values.total));
  const material = sum(rows.map(row => Number(row.values.material)));
  const labour = sum(rows.map(row => Number(row.values.labour)));
  return {
    stats: [
      { label: 'Production cost', value: sum(rows.map(row => Number(row.values.total))), format: 'money' },
      { label: 'Materials', value: material, format: 'money', detail: pct(material, material + labour) + '% of cost' },
      { label: 'Piecework labour', value: labour, format: 'money' },
      { label: 'Scrap recovered', value: sum(rows.map(row => Number(row.values.scrap))), format: 'money' },
    ],
    columns: [
      { key: 'item', label: 'Output' }, { key: 'stage', label: 'Stage', muted: true }, { key: 'good', label: 'Good units', format: 'count' },
      { key: 'material', label: 'Materials', format: 'money' }, { key: 'labour', label: 'Labour', format: 'money' },
      { key: 'scrap', label: 'Scrap credit', format: 'money' }, { key: 'total', label: 'Total cost', format: 'money' },
      { key: 'unit', label: 'Cost per unit', format: 'money' },
    ],
    rows,
    totals: { good: sum(rows.map(row => Number(row.values.good))), material, labour, scrap: sum(rows.map(row => Number(row.values.scrap))),
      total: sum(rows.map(row => Number(row.values.total))) },
    note: 'Final assembly cost includes each sub-assembly at its own cost, so sub-assembly and finished product rows should not be added together.',
    empty: 'No posted production in this period.',
  };
}

function wastage(ctx: ReportContext): ReportResult {
  const runs = runsIn(ctx);
  const rows = runs.filter(run => run.rejectQty > 0 || (run.scrapLines ?? []).length || run.consumptionLines.some(line => line.extraRejectedQty > 0)).map(run => {
    const scrapKg = roundQuantity((run.scrapLines ?? []).filter(line => line.unit === 'kg').reduce((total, line) => total + line.quantity, 0), 'kg');
    return { id: run.id, values: { batch: run.batchNumber, date: run.date, item: itemOf(ctx.data, run.outputItemId)?.name ?? 'Unknown item',
      crew: run.crewName, reject: run.rejectQty, rejectRate: pct(run.rejectQty, run.goodQty + run.rejectQty), unit: 'kg', scrapKg,
      scrapValue: run.scrapCredit, reason: run.varianceReason ?? run.notes ?? null } };
  }).sort((a, b) => String(b.values.date).localeCompare(String(a.values.date)));
  const good = runs.reduce((total, run) => total + run.goodQty, 0);
  const reject = runs.reduce((total, run) => total + run.rejectQty, 0);
  return {
    stats: [
      { label: 'Rejected units', value: reject, format: 'count', tone: reject ? 'warning' : undefined },
      { label: 'Reject rate', value: pct(reject, good + reject), format: 'pct' },
      { label: 'Scrap recovered', value: roundQuantity(sum(rows.map(row => Number(row.values.scrapKg))), 'kg') + ' kg' },
      { label: 'Scrap value', value: sum(rows.map(row => Number(row.values.scrapValue))), format: 'money' },
    ],
    columns: [
      { key: 'batch', label: 'Batch' }, { key: 'date', label: 'Date', format: 'date' }, { key: 'item', label: 'Output' },
      { key: 'crew', label: 'Crew', muted: true }, { key: 'reject', label: 'Rejected', format: 'count' },
      { key: 'rejectRate', label: 'Reject rate', format: 'pct' }, { key: 'scrapKg', label: 'Scrap', format: 'qty', unitKey: 'unit' },
      { key: 'scrapValue', label: 'Scrap value', format: 'money' }, { key: 'reason', label: 'Note', muted: true },
    ],
    rows,
    totals: { reject, scrapValue: sum(rows.map(row => Number(row.values.scrapValue))) },
    empty: 'No rejects or scrap in this period.',
  };
}

/* ---------- Payroll & HR ---------- */

function thekaSummary(ctx: ReportContext): ReportResult {
  const lines = weeklyThekaLines(ctx.data).filter(line => line.payDate && within(line.payDate, ctx));
  const rows = [...group(lines, line => line.crewId)].map(([id, own]) => {
    const net = sum(own.map(line => line.netPay));
    const paid = sum(own.filter(line => line.paymentStatus !== 'unpaid').map(line => line.netPay));
    return { id, tone: net - paid > 0.004 ? 'warning' as const : undefined, values: {
      crew: own[0].crewName, operation: own[0].operation, weeks: new Set(own.map(line => line.payDate)).size,
      units: own.reduce((total, line) => total + line.approvedUnits, 0), gross: sum(own.map(line => line.grossEarnings)),
      adjustments: sum(own.map(line => line.adjustments)), net, paid, unpaid: r2(net - paid) || null,
    } };
  }).sort((a, b) => Number(b.values.net) - Number(a.values.net));
  const net = sum(rows.map(row => Number(row.values.net)));
  const unpaid = sum(rows.map(row => Number(row.values.unpaid ?? 0)));
  return {
    stats: [
      { label: 'Piecework earned', value: net, format: 'money' },
      { label: 'Paid', value: sum(rows.map(row => Number(row.values.paid))), format: 'money' },
      { label: 'Unpaid', value: unpaid, format: 'money', tone: unpaid ? 'warning' : undefined },
      { label: 'Pay weeks', value: new Set(lines.map(line => line.payDate)).size, format: 'count' },
    ],
    columns: [
      { key: 'crew', label: 'Crew' }, { key: 'operation', label: 'Work', muted: true }, { key: 'weeks', label: 'Weeks', format: 'count' },
      { key: 'units', label: 'Units', format: 'count' }, { key: 'gross', label: 'Earned', format: 'money' },
      { key: 'adjustments', label: 'Adjustments', format: 'money' }, { key: 'net', label: 'Net pay', format: 'money' },
      { key: 'paid', label: 'Paid', format: 'money' }, { key: 'unpaid', label: 'Unpaid', format: 'money' },
    ],
    rows,
    totals: { units: sum(rows.map(row => Number(row.values.units))), gross: sum(rows.map(row => Number(row.values.gross))),
      adjustments: sum(rows.map(row => Number(row.values.adjustments))), net, paid: sum(rows.map(row => Number(row.values.paid))), unpaid },
    note: 'Grouped by Thursday pay date. Weeks not yet approved are included at their calculated amount.',
    empty: 'No piecework pay weeks in this period.',
  };
}

function workerPay(ctx: ReportContext): ReportResult {
  const people = new Map<string, { name: string; crew: string; units: number; batches: number; pay: number }>();
  const unassigned = new Map<string, { crew: string; units: number; batches: number; pay: number }>();
  for (const run of ctx.data.productionRuns) {
    if (run.status !== 'posted' || !within(run.date, ctx)) continue;
    const pay = batchWorkerPay(ctx.data, run);
    if (!pay) {
      const entry = unassigned.get(run.crewId) ?? { crew: run.crewName, units: 0, batches: 0, pay: 0 };
      unassigned.set(run.crewId, { ...entry, units: entry.units + run.goodQty, batches: entry.batches + 1, pay: r2(entry.pay + batchLaborCost(ctx.data, run).total) });
      continue;
    }
    for (const row of pay) {
      const entry = people.get(row.employeeId) ?? { name: row.employeeName, crew: run.crewName, units: 0, batches: 0, pay: 0 };
      people.set(row.employeeId, { ...entry, units: entry.units + row.goodQty, batches: entry.batches + 1, pay: r2(entry.pay + row.pay) });
    }
  }
  const employee = (id: string) => ctx.data.employees.find(row => row.id === id);
  const rows = [
    ...[...people].map(([id, entry]) => ({ id, values: {
      code: employee(id)?.code ?? '', employee: employee(id)?.name ?? entry.name, crew: employee(id)?.crewName ?? entry.crew,
      batches: entry.batches, units: entry.units, rate: entry.units ? r2(entry.pay / entry.units) : null, pay: entry.pay,
    } })).sort((a, b) => b.values.pay - a.values.pay),
    ...[...unassigned].map(([id, entry]) => ({ id: 'unassigned-' + id, tone: 'warning' as const, values: {
      code: '', employee: 'Units not given to people yet', crew: entry.crew, batches: entry.batches, units: entry.units, rate: null, pay: entry.pay,
    } })),
  ];
  const pay = sum(rows.map(row => Number(row.values.pay)));
  const units = rows.reduce((total, row) => total + Number(row.values.units), 0);
  const waiting = sum([...unassigned.values()].map(entry => entry.pay));
  return {
    stats: [
      { label: 'Piecework earned', value: pay, format: 'money' },
      { label: 'Accepted units', value: units, format: 'count' },
      { label: 'People paid', value: people.size, format: 'count' },
      { label: 'Not given to people', value: waiting, format: 'money', tone: waiting ? 'warning' : undefined },
    ],
    columns: [
      { key: 'code', label: 'Code', muted: true }, { key: 'employee', label: 'Person' }, { key: 'crew', label: 'Crew', muted: true },
      { key: 'batches', label: 'Batches', format: 'count' }, { key: 'units', label: 'Units made', format: 'count' },
      { key: 'rate', label: 'Average rate', format: 'money' }, { key: 'pay', label: 'Earned', format: 'money' },
    ],
    rows,
    totals: { units, pay },
    note: 'Each person is paid for the accepted units they made, at the batch piece rate, by batch date. Crew bonuses and deductions on the Thursday pay page are not included.',
    empty: 'No posted piecework batches in this period.',
  };
}

function attendanceSummary(ctx: ReportContext): ReportResult {
  const rows = ctx.data.employees.map(employee => {
    const record = ctx.data.attendance.find(entry => entry.employeeId === employee.id);
    const days = Object.entries(record?.days ?? {}).filter(([date]) => within(date, ctx)).map(([, code]) => code);
    const count = (code: string) => days.filter(entry => entry === code).length;
    const present = count('P') + count('OT') + count('H');
    const absent = count('A');
    const leave = count('L');
    const rate = pct(present, present + absent);
    return { id: employee.id, tone: rate < 85 && present + absent > 0 ? 'warning' as const : undefined, values: {
      code: employee.code, employee: employee.name, department: employee.department, present, half: count('H'), overtime: count('OT'),
      absent, leave, rate: present + absent ? rate : null } };
  }).filter(row => Number(row.values.present) + Number(row.values.absent) + Number(row.values.leave) > 0)
    .sort((a, b) => Number(a.values.rate ?? 100) - Number(b.values.rate ?? 100));
  const present = sum(rows.map(row => Number(row.values.present)));
  const absent = sum(rows.map(row => Number(row.values.absent)));
  return {
    stats: [
      { label: 'Attendance rate', value: pct(present, present + absent), format: 'pct', tone: pct(present, present + absent) < 90 ? 'warning' : 'success' },
      { label: 'Days absent', value: absent, format: 'count' },
      { label: 'Days on leave', value: sum(rows.map(row => Number(row.values.leave))), format: 'count' },
      { label: 'Overtime days', value: sum(rows.map(row => Number(row.values.overtime))), format: 'count' },
    ],
    columns: [
      { key: 'code', label: 'Code', muted: true }, { key: 'employee', label: 'Employee' }, { key: 'department', label: 'Department', muted: true },
      { key: 'present', label: 'Present', format: 'count' }, { key: 'half', label: 'Half days', format: 'count' },
      { key: 'overtime', label: 'Overtime', format: 'count' }, { key: 'absent', label: 'Absent', format: 'count' },
      { key: 'leave', label: 'Leave', format: 'count' }, { key: 'rate', label: 'Attendance', format: 'pct' },
    ],
    rows,
    totals: { present, half: sum(rows.map(row => Number(row.values.half))), overtime: sum(rows.map(row => Number(row.values.overtime))), absent,
      leave: sum(rows.map(row => Number(row.values.leave))) },
    note: 'Half days and overtime days count as present. Attendance rate leaves out approved leave.',
    empty: 'No attendance marked in this period.',
  };
}

const EARNING: Record<string, string> = { monthly_salary: 'Monthly salary', daily_wage: 'Daily wage', fixed_weekly: 'Weekly wage', theka_piece_rate: 'Piecework' };

function headcount(ctx: ReportContext): ReportResult {
  const rows = [...group(ctx.data.employees, employee => employee.department)].map(([department, own]) => {
    const values: Record<string, Cell> = { department, total: own.length, active: own.filter(row => row.status === 'active').length,
      leave: own.filter(row => row.status === 'on_leave').length };
    for (const method of Object.keys(EARNING)) values[method] = own.filter(row => row.earningMethod === method).length || null;
    return { id: department, values };
  }).sort((a, b) => Number(b.values.total) - Number(a.values.total));
  return {
    stats: [
      { label: 'Employees', value: ctx.data.employees.length, format: 'count' },
      { label: 'On leave', value: ctx.data.employees.filter(row => row.status === 'on_leave').length, format: 'count' },
      { label: 'On piecework', value: ctx.data.employees.filter(row => row.earningMethod === 'theka_piece_rate').length, format: 'count' },
      { label: 'Departments', value: rows.length, format: 'count' },
    ],
    columns: [
      { key: 'department', label: 'Department' }, { key: 'total', label: 'Employees', format: 'count' },
      { key: 'active', label: 'Working', format: 'count' }, { key: 'leave', label: 'On leave', format: 'count' },
      ...Object.entries(EARNING).map(([key, label]) => ({ key, label, format: 'count' as const })),
    ],
    rows,
    totals: Object.fromEntries(['total', 'active', 'leave', ...Object.keys(EARNING)].map(key => [key, sum(rows.map(row => Number(row.values[key] ?? 0)))])),
    empty: 'No employees yet.',
  };
}

/* ---------- Party ledger ---------- */

export interface LedgerLine {
  id: string;
  date: string;
  reference: string;
  details: string;
  debit: number;
  credit: number;
  /** Signed: positive is the party's normal side (customer owes us, we owe the supplier). */
  balance: number;
}

/** Dr/Cr label for a signed party balance. Customers are debit-normal, suppliers credit-normal. */
export function balanceSide(kind: LedgerParty['kind'], balance: number) {
  if (Math.abs(balance) < 0.005) return '';
  return (balance > 0) === (kind === 'customer') ? 'Dr' : 'Cr';
}

export function partyLedger(data: ErpSeedData, party: LedgerParty, start: string, end: string) {
  const customer = party.kind === 'customer';
  const activity = partyActivity(data, customer ? 'ar' : 'ap').get(party.id) ?? [];
  const statement = partyStatement(activity, start, end);
  const documents = new Map<string, string>([
    ...data.salesInvoices.map(invoice => [invoice.id, invoice.invoiceNumber] as const),
    ...data.purchaseInvoices.map(invoice => [invoice.id, invoice.invoiceNumber] as const),
    ...(data.partyOpenings ?? []).map(opening => [opening.id, opening.number] as const),
  ]);
  const lines: LedgerLine[] = statement.lines.map(line => {
    let details = line.description;
    const sale = customer ? data.salesInvoices.find(invoice => invoice.id === line.id) : undefined;
    const bill = !customer ? data.purchaseInvoices.find(invoice => invoice.id === line.id) : undefined;
    if (sale && line.description === 'Invoice') {
      const fans = sale.lines.reduce((total, row) => total + row.qty, 0);
      details = 'Sales invoice · ' + fans.toLocaleString('en-PK') + (fans === 1 ? ' unit' : ' units');
    } else if (bill && line.description === 'Invoice') {
      details = 'Supplier bill' + (bill.supplierReference ? ' · their ref ' + bill.supplierReference : '');
    } else {
      const against = line.invoiceId ? documents.get(line.invoiceId) : undefined;
      if (against && against !== line.reference) details += ' · against ' + against;
    }
    const increase = line.amount > 0;
    const amount = r2(Math.abs(line.amount));
    // A customer's balance rises with debits; a supplier's with credits.
    return { id: line.id, date: line.date, reference: line.reference, details,
      debit: increase === customer ? amount : 0, credit: increase === customer ? 0 : amount, balance: r2(line.balance) };
  });
  return {
    opening: r2(statement.opening), closing: r2(statement.closing), lines,
    debit: sum(lines.map(line => line.debit)), credit: sum(lines.map(line => line.credit)),
  };
}

function partyLedgerReport(ctx: ReportContext): ReportResult {
  const columns: ReportColumn[] = [
    { key: 'date', label: 'Date', format: 'date' }, { key: 'reference', label: 'Ref no.' }, { key: 'details', label: 'Details' },
    { key: 'debit', label: 'Debit', format: 'money' }, { key: 'credit', label: 'Credit', format: 'money' },
    { key: 'balance', label: 'Balance', format: 'money' }, { key: 'side', label: 'Dr/Cr' },
  ];
  if (!ctx.party) return { stats: [], columns, rows: [], empty: 'Choose a customer or supplier.' };
  const { kind } = ctx.party;
  const ledger = partyLedger(ctx.data, ctx.party, ctx.start, ctx.end);
  const row = (id: string, values: Omit<LedgerLine, 'id'>): ReportRow => ({ id, values: { ...values,
    debit: values.debit || null, credit: values.credit || null, balance: Math.abs(values.balance), side: balanceSide(kind, values.balance) } });
  return {
    stats: [
      { label: 'Opening balance', value: ledger.opening, format: 'money' },
      { label: 'Debits', value: ledger.debit, format: 'money' },
      { label: 'Credits', value: ledger.credit, format: 'money' },
      { label: 'Closing balance', value: ledger.closing, format: 'money' },
    ],
    columns,
    rows: [row('opening', { date: ctx.start, reference: '', details: 'Opening balance', debit: 0, credit: 0, balance: ledger.opening }),
      ...ledger.lines.map(line => row(line.id, line))],
    totals: { debit: ledger.debit, credit: ledger.credit, balance: Math.abs(ledger.closing), side: balanceSide(kind, ledger.closing) },
  };
}

/* ------------------------------------------------------------------ */
/* Report list                                                          */
/* ------------------------------------------------------------------ */

export const REPORTS: ReportDef[] = [
  // Financial statements
  { id: 'profit_loss', category: 'financial_reports', title: 'Profit & loss', summary: 'Sales, cost of goods sold, expenses and net profit', access: 'accounts', range: 'period', page: 'profit_loss' },
  { id: 'balance_sheet', category: 'financial_reports', title: 'Balance sheet', summary: 'What the business owns and owes, and owner equity, on a date', access: 'accounts', range: 'as_at', build: balanceSheetReport },
  { id: 'trial_balance', category: 'financial_reports', title: 'Trial balance', summary: 'Debit and credit balance of every account, to check the books agree', access: 'accounts', range: 'as_at', build: trialBalance },
  { id: 'cash_flow', category: 'financial_reports', title: 'Cash flow', summary: 'Money in and out of cash and bank, by where it came from or went', access: 'accounts', range: 'period', build: cashFlow },
  { id: 'cogs', category: 'financial_reports', title: 'Cost of goods sold', summary: 'Cost of goods sold (COGS) by dealer invoice', access: 'accounts', range: 'period', page: 'cogs' },
  // Sales
  { id: 'sales_by_customer', category: 'sales_reports', title: 'Sales by customer', summary: 'Net sales, returns and share for each dealer and customer', access: 'all', range: 'period', build: salesByCustomer },
  { id: 'sales_by_item', category: 'sales_reports', title: 'Sales by product', summary: 'Units sold, returned and average selling price by product', access: 'all', range: 'period', build: salesByItem },
  { id: 'sales_by_category', category: 'sales_reports', title: 'Sales by product category', summary: 'Net sales, cost and gross profit for fans, washing machines, heaters and each other category', access: 'all', range: 'period', build: salesByCategory },
  { id: 'sales_by_city', category: 'sales_reports', title: 'Sales by city', summary: 'Where sales come from: customers, invoices and sales per city', access: 'all', range: 'period', build: salesByCity },
  { id: 'sales_trend', category: 'sales_reports', title: 'Monthly sales trend', summary: 'Net sales month by month, with change from the month before', access: 'all', range: 'period', build: salesTrend },
  { id: 'sales_margin', category: 'sales_reports', title: 'Gross profit by product', summary: 'Sales, cost and margin for each model', access: 'accounts', range: 'period', build: salesMargin },
  { id: 'sales_register', category: 'sales_reports', title: 'Sales invoice register', summary: 'Every invoice with amount, payments, balance and due date', access: 'all', range: 'period', build: salesRegister },
  { id: 'sales_returns', category: 'sales_reports', title: 'Sales returns', summary: 'Units returned by customers, credit given and reasons', access: 'all', range: 'period', build: salesReturnsReport },
  { id: 'open_sales_orders', category: 'sales_reports', title: 'Pending sales orders', summary: 'Products ordered but not yet invoiced, and late deliveries', access: 'all', range: 'none', build: openSalesOrders },
  { id: 'dispatch_status', category: 'sales_reports', title: 'Dispatch status', summary: 'Shipments ready, on the road and delivered', access: 'all', range: 'period', build: dispatchReport },
  // Purchases
  { id: 'purchases_by_supplier', category: 'purchase_reports', title: 'Purchases by supplier', summary: 'Goods received, returns and share for each supplier', access: 'costs', range: 'period', build: purchasesBySupplier },
  { id: 'purchases_by_item', category: 'purchase_reports', title: 'Purchases by material', summary: 'Quantity and amount bought for each material, with average rate', access: 'costs', range: 'period', build: purchasesByItem },
  { id: 'purchase_rates', category: 'purchase_reports', title: 'Purchase rate history', summary: 'Rate paid on each receipt and change from the previous one', access: 'costs', range: 'period', build: purchaseRates },
  { id: 'open_purchase_orders', category: 'purchase_reports', title: 'Open purchase orders', summary: 'Materials ordered but not yet received, and late deliveries', access: 'all', range: 'none', build: openPurchaseOrders },
  { id: 'purchase_register', category: 'purchase_reports', title: 'Supplier bill register', summary: 'Every supplier bill with amount, payments, balance and match status', access: 'accounts', range: 'period', build: purchaseRegister },
  { id: 'purchase_returns', category: 'purchase_reports', title: 'Purchase returns', summary: 'Materials returned to suppliers and credit received', access: 'costs', range: 'period', build: purchaseReturnsReport },
  // Expenses
  { id: 'expenses_by_head', category: 'expense_reports', title: 'Expenses by head', summary: 'Total spent under each expense head and its share', access: 'accounts', range: 'period', build: expensesByHead },
  { id: 'expense_trend', category: 'expense_reports', title: 'Monthly expense trend', summary: 'Expenses month by month for the main heads', access: 'accounts', range: 'period', build: expenseTrend },
  { id: 'expense_register', category: 'expense_reports', title: 'Expense register', summary: 'Every expense entry with head, details and how it was paid', access: 'accounts', range: 'period', build: expenseRegister },
  { id: 'payment_vouchers', category: 'expense_reports', title: 'Payment vouchers', summary: 'All payments made, by payee and method, with bank check', access: 'accounts', range: 'period', build: paymentVouchers },
  // Receivables & payables
  { id: 'party_ledger', category: 'party_reports', title: 'Party ledger', summary: 'Statement of account for one customer or supplier, with every debit, credit and running balance', access: 'accounts', range: 'period', build: partyLedgerReport },
  { id: 'receivables_payables', category: 'party_reports', title: 'Customer & supplier aging', summary: 'Outstanding balances split by how long they have been due', access: 'accounts', range: 'period', page: 'receivables_payables' },
  { id: 'customer_balances', category: 'party_reports', title: 'Customer balances & credit', summary: 'Balance, credit limit used, overdue amount and last payment', access: 'accounts', range: 'none', build: customerBalances },
  { id: 'supplier_balances', category: 'party_reports', title: 'Supplier balances', summary: 'What is owed to each supplier, overdue bills and next due date', access: 'accounts', range: 'none', build: supplierBalances },
  { id: 'collections', category: 'party_reports', title: 'Customer collections', summary: 'Payments received from customers, by method', access: 'accounts', range: 'period', build: collections },
  { id: 'parchi_report', category: 'party_reports', title: 'Parchi report', summary: 'Outstanding, overdue and settled parchis, aging and by party', access: 'accounts', range: 'none', page: 'parchi_report' },
  // Stock
  { id: 'inventory_valuation', category: 'inventory_reports', title: 'Stock value', summary: 'Current value of materials, sub-assemblies, finished products and scrap', access: 'costs', range: 'period', page: 'inventory_valuation' },
  { id: 'stock_summary', category: 'inventory_reports', title: 'Stock summary', summary: 'Opening, in, out and closing quantity for every item', access: 'costs', range: 'period', build: stockSummary },
  { id: 'reorder', category: 'inventory_reports', title: 'Reorder list', summary: 'Items at or below their reorder level and what is already on order', access: 'all', range: 'none', build: reorderReport },
  { id: 'stock_ageing', category: 'inventory_reports', title: 'Slow-moving stock', summary: 'How long stock has sat unused, in age bands with its value', access: 'costs', range: 'none', build: stockAgeing },
  { id: 'stock_ledger', category: 'inventory_reports', title: 'Stock ledger', summary: 'Every stock movement in and out, with reference and value', access: 'costs', range: 'period', build: stockLedger },
  // Production
  { id: 'production_summary', category: 'production_reports', title: 'Production summary', summary: 'Sub-assemblies and finished products made, rejects and yield by model', access: 'all', range: 'period', build: productionSummary },
  { id: 'copper_variance', category: 'production_reports', title: 'Copper usage variance', summary: 'Copper wire used against the recipe for each winding batch', access: 'all', range: 'period', build: copperVariance },
  { id: 'material_usage', category: 'production_reports', title: 'Material usage vs recipe', summary: 'Each material used in production against the bill of materials', access: 'all', range: 'period', build: materialUsage },
  { id: 'crew_performance', category: 'production_reports', title: 'Crew output', summary: 'Good units, output per day and reject rate for each crew', access: 'all', range: 'period', build: crewPerformance },
  { id: 'production_cost', category: 'production_reports', title: 'Production cost per unit', summary: 'Materials, labour and scrap credit per sub-assembly and product', access: 'costs', range: 'period', build: productionCost },
  { id: 'wastage', category: 'production_reports', title: 'Rejects & scrap', summary: 'Rejected units and scrap recovered, batch by batch', access: 'all', range: 'period', build: wastage },
  // Payroll & HR
  { id: 'theka_summary', category: 'payroll_reports', title: 'Piecework pay by crew', summary: 'Thursday piecework earned, paid and unpaid for each crew', access: 'payroll', range: 'period', build: thekaSummary },
  { id: 'worker_pay', category: 'payroll_reports', title: 'Piecework pay by person', summary: 'Units each person made and what they earned for them', access: 'payroll', range: 'period', build: workerPay },
  { id: 'attendance_summary', category: 'payroll_reports', title: 'Attendance summary', summary: 'Present, absent, leave and overtime days per employee', access: 'payroll', range: 'period', build: attendanceSummary },
  { id: 'headcount', category: 'payroll_reports', title: 'Headcount', summary: 'Employees by department and how they are paid', access: 'all', range: 'none', build: headcount },
];

export function reportById(id: string | undefined) {
  return REPORTS.find(report => report.id === id);
}

export function reportsIn(category: ReportCategoryId) {
  return REPORTS.filter(report => report.category === category);
}

export function categoryOfPage(page: SubPageId): ReportCategoryId | undefined {
  return REPORTS.find(report => report.page === page)?.category;
}

export function runReport(report: ReportDef, ctx: ReportContext): ReportResult | undefined {
  return report.build?.(ctx);
}

/** Rows as CSV text, with formatted headers and raw numbers. */
export function reportCsv(result: ReportResult) {
  const quote = (value: Cell) => {
    if (value === null || value === undefined) return '';
    const text = String(value);
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  const lines = [result.columns.map(column => quote(column.label)).join(',')];
  for (const row of result.rows) lines.push(result.columns.map(column => quote(row.values[column.key] ?? null)).join(','));
  if (result.totals) lines.push(result.columns.map((column, index) => quote(index === 0 ? 'Total' : result.totals?.[column.key] ?? null)).join(','));
  return lines.join('\n');
}
