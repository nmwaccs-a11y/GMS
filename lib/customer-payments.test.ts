import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { postCustomerPayment } from './customer-payments';
import { reversePosting } from './posting-reversals';

test('an older invoice reference records a receipt against the customer without creating or paying a sales invoice', () => {
  const data = createInitialSeedData();
  const dealer = data.dealers[0];
  const input = { dealerId: dealer.id, invoiceNumber: ' OLD-42 ', manualInvoice: true, amount: 1250, method: 'Cash' as const, reference: '' };
  const { next } = postCustomerPayment(data, input, 'legacy-payment', '2026-12-07');
  const receipt = next.customerReceipts[0];
  assert.equal(receipt.invoiceNumber, 'OLD-42');
  assert.equal(receipt.manualInvoice, true);
  assert.deepEqual(next.salesInvoices, data.salesInvoices);
  assert.equal(next.dealers[0].outstandingBalance, dealer.outstandingBalance - input.amount);
  assert.equal(next.journalEntries[0].lines[1].credit, input.amount);
  const reversed = reversePosting(next, { kind: 'customer_payment', reference: receipt.receiptNumber, date: '2026-12-07', reason: 'Verified deposit' }, 'reverse', 'owner_admin').data;
  const corrected = postCustomerPayment(reversed, { ...input, amount: 1000 }, 'replacement', '2026-12-07').next;
  assert.equal(corrected.customerReceipts[0].amount, 1000);
  assert.equal(corrected.customerReceipts[1].amount, 1250);
  assert.ok(corrected.customerReceipts[1].reversal);
  assert.equal(corrected.dealers[0].outstandingBalance, dealer.outstandingBalance - 1000);
  assert.deepEqual(corrected.salesInvoices, data.salesInvoices);
  assert.throws(() => postCustomerPayment(data, { ...input, invoiceNumber: ' ' }, 'empty', '2026-12-07'), /older invoice number/);
  assert.throws(() => postCustomerPayment(data, { ...input, invoiceNumber: data.salesInvoices[0].invoiceNumber.toLowerCase() }, 'duplicate', '2026-12-07'), /already in the ERP/);
});
