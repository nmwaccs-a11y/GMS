import { reminderShowDate as showDate, type CollectionRow, type ReminderTerms } from '@/lib/collections';
import type { ErpSeedData } from '@/lib/erp-seed';
import type { SalesInvoice } from '@/lib/erp-types';
import { purchaseMoney as money, type PurchaseDocument } from '@/lib/print-purchase';
import { salesInvoiceDocument } from '@/lib/print-sales';

const field = (label: string, value: string) => ({ label, value });

/**
 * The invoice as it goes out with a reminder. Its figures stay as they are in the books; the due date follows the
 * reminder, and an amount typed for the reminder is shown as the amount asked for now.
 */
export function reminderInvoiceDocument(data: ErpSeedData, invoice: SalesInvoice, balance: number, terms: ReminderTerms): PurchaseDocument {
  const record = salesInvoiceDocument(data, invoice);
  const details = record.details.flatMap(detail => detail.label !== 'Due date' ? [detail]
    : terms.dueDate === null ? [] : [field('Due date', terms.dueDate)]);
  if (terms.amount !== balance) details.push(field('Amount asked for now', money(terms.amount)));
  // The reminder asks for this invoice alone, and older amounts may have been paid since it was made.
  return { ...record, details, account: undefined };
}

/** A one-page paper asking for one unpaid amount. The only paper an opening balance has, as no invoice was made for it here. */
export function paymentReminderDocument(data: ErpSeedData, row: CollectionRow, terms: ReminderTerms, today: string): PurchaseDocument {
  // More than the books hold: the original figures would not add up to it, so the paper states only what is asked.
  const above = terms.amount > row.balance;
  const breakdown = [];
  if (!above && row.collected > 0) breakdown.push(field('Received so far', money(-row.collected)));
  if (terms.amount < row.balance) breakdown.push(field('Full balance', money(row.balance)));
  return {
    title: 'Payment reminder', reference: row.reference, date: showDate(today), partyLabel: 'Customer',
    supplier: data.dealers.find(dealer => dealer.id === row.customerId),
    details: terms.dueDate === null ? [] : [field('Due date', showDate(terms.dueDate))],
    columns: ['Details', 'Date', 'Original amount', 'Amount due'],
    lines: [{ material: row.kind === 'invoice' ? 'Sales invoice' : 'Opening balance', sku: row.reference, quantity: showDate(row.date),
      rate: above ? '—' : money(row.total), amount: money(terms.amount) }],
    breakdown, total: field('Amount due', money(terms.amount)),
    note: field('Note', 'Kindly arrange the payment at your earliest. If you have already paid, please share the payment details so we can update our records.'),
  };
}
