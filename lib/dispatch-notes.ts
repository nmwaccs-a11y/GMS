import type { ErpSeedData } from './erp-seed';
import type { SalesInvoice, UserRole } from './erp-types';
import { salesAmount, salesTaxOn } from './sales';

/**
 * A duplicate dispatch note: a second copy of an invoice's dispatch note printed with lower unit
 * prices. It is kept beside the invoice and never changes the invoice, stock or the customer balance.
 */
export interface DuplicateDispatchNote {
  id: string;
  /** DDN-0001, DDN-0002… */
  number: string;
  invoiceId: string;
  method: 'percent' | 'price';
  /** The reduction in percent when `method` is 'percent'. */
  percent?: number;
  /** One unit price for each invoice line, in the invoice's line order. */
  unitPrices: number[];
  createdAt: string;
  createdBy: UserRole;
}

export type DuplicateDispatchInput =
  | { invoiceId: string; method: 'percent'; percent: number }
  | { invoiceId: string; method: 'price'; unitPrices: number[] };

export const canMakeDuplicateDispatchNotes = (role: UserRole) =>
  role === 'owner_admin' || role === 'accounts_officer' || role === 'dispatch_clerk';
export const canDeleteDuplicateDispatchNotes = (role: UserRole) => role === 'owner_admin' || role === 'accounts_officer';

export const invoiceDuplicates = (data: Pick<ErpSeedData, 'duplicateDispatchNotes'>, invoiceId: string) =>
  (data.duplicateDispatchNotes ?? []).filter(note => note.invoiceId === invoiceId).sort((a, b) => a.number.localeCompare(b.number));

/** The unit prices a duplicate prints for each line of `invoice`. Throws a message the user can act on. */
export function duplicateUnitPrices(invoice: Pick<SalesInvoice, 'lines'>, input: DuplicateDispatchInput): number[] {
  if (input.method === 'percent') {
    const percent = Number(input.percent);
    if (!Number.isFinite(percent) || percent <= 0 || percent >= 100) throw new Error('Enter a reduction above 0% and below 100%.');
    // Whole rupees, so the copy reads like a normal price list.
    return invoice.lines.map(line => Math.round(line.unitPrice * (100 - percent) / 100));
  }
  if (input.unitPrices.length !== invoice.lines.length) throw new Error('Enter a unit price for every product.');
  return input.unitPrices.map((value, index) => {
    const price = Number(value);
    const original = invoice.lines[index].unitPrice;
    if (!Number.isFinite(price) || price < 0) throw new Error('Unit prices must be 0 or more.');
    if (salesAmount(price) > original) throw new Error('A duplicate unit price cannot be higher than the original price of ' + original + '.');
    return salesAmount(price);
  });
}

/** Subtotal, discount and shipment value of a duplicate; the invoice discount shrinks in step with the prices. */
export function duplicateTotals(invoice: Pick<SalesInvoice, 'lines' | 'subtotal' | 'discount' | 'discountPercent' | 'taxRate'>, unitPrices: number[]) {
  const amounts = invoice.lines.map((line, index) => salesAmount(line.qty * (unitPrices[index] ?? line.unitPrice)));
  const subtotal = salesAmount(amounts.reduce((sum, amount) => sum + amount, 0));
  const discount = invoice.discountPercent ? salesAmount(subtotal * invoice.discountPercent / 100)
    : invoice.subtotal > 0 ? Math.min(subtotal, Math.round(invoice.discount * subtotal / invoice.subtotal)) : 0;
  const tax = salesTaxOn(salesAmount(subtotal - discount), invoice.taxRate);
  return { amounts, subtotal, discount, tax, total: salesAmount(subtotal - discount + tax) };
}

function nextNumber(notes: DuplicateDispatchNote[]) {
  const highest = notes.reduce((max, note) => Math.max(max, Number(/^DDN-(\d+)$/.exec(note.number)?.[1] ?? 0)), 0);
  return 'DDN-' + String(highest + 1).padStart(4, '0');
}

/** Returns the duplicate notes with a new one for `input.invoiceId` added. */
export function addDuplicateDispatchNote(data: ErpSeedData, input: DuplicateDispatchInput, id: string, role: UserRole, now: string): DuplicateDispatchNote[] {
  if (!canMakeDuplicateDispatchNotes(role)) throw new Error('Only the owner, an accounts officer or a dispatch clerk can make duplicate dispatch notes.');
  const invoice = data.salesInvoices.find(entry => entry.id === input.invoiceId);
  if (!invoice || invoice.status !== 'posted') throw new Error('This invoice is not posted, so it has no dispatch note.');
  if (invoice.voidedDate) throw new Error('This invoice was reversed, so its dispatch note cannot be copied.');
  const notes = data.duplicateDispatchNotes ?? [];
  const note: DuplicateDispatchNote = {
    id, number: nextNumber(notes), invoiceId: invoice.id, method: input.method,
    ...(input.method === 'percent' ? { percent: Number(input.percent) } : {}),
    unitPrices: duplicateUnitPrices(invoice, input), createdAt: now, createdBy: role,
  };
  return [...notes, note];
}

export function deleteDuplicateDispatchNote(data: ErpSeedData, id: string, role: UserRole): DuplicateDispatchNote[] {
  if (!canDeleteDuplicateDispatchNotes(role)) throw new Error('Only the owner or an accounts officer can delete duplicate dispatch notes.');
  const notes = data.duplicateDispatchNotes ?? [];
  if (!notes.some(note => note.id === id)) throw new Error('This duplicate dispatch note no longer exists.');
  return notes.filter(note => note.id !== id);
}

export const duplicateLabel = (note: DuplicateDispatchNote) =>
  note.method === 'percent' ? note.number + ' · ' + note.percent + '% lower' : note.number + ' · set prices';
