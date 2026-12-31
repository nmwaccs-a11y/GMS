import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBooksIntegrity, balance, sum } from './books-integrity';
import { pendingCollections } from './collections';
import { postCustomerPayment } from './customer-payments';
import { billsTotal, customerOpenBills, postDirectPayment, supplierOpenBills, type DirectPaymentInput } from './direct-payments';
import { canAccessEntryCollection, entryEditor } from './entry-edits';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { applyCashbookEntry, moneyEntries } from './finance-registers';
import { buildCatalogItem } from './item-master';
import { partyActivity, partyStatement, postSupplierPayment } from './party-ledger';
import { openingSettled, postPartyOpening } from './party-master';
import { reversePosting } from './posting-reversals';
import { applyPurchaseAction } from './procurement';
import { reportById, runReport } from './reports';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';

const TODAY = '2026-12-10';
const OWNER = 'owner_admin' as const;

/** One customer owing 130,000 (opening 50,000 due first, invoice 80,000) and one supplier owed 100,000 (opening 40,000, bill 60,000). */
function book(): ErpSeedData {
  const blank = createBlankLedger();
  const fan = buildCatalogItem([], { name: 'Ceiling fan', baseUnit: 'pcs', status: 'active', reorderLevel: 0, profile: { kind: 'fan', subtype: 'finished_fan', location: 'FG',
    tracking: 'none', fanFamily: 'ceiling', specs: { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' } } }, 'fan');
  const wire = buildCatalogItem([fan], { name: 'Copper wire', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: { kind: 'wire', subtype: 'enamelled_wire',
    location: 'Main store', tracking: 'spool', specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } } }, 'wire');
  let data = { ...blank, items: [{ ...fan }, wire],
    suppliers: ['sup', 'sup2'].map((id, index) => ({ id, code: 'SUP-' + index, name: index ? 'Other Supplier' : 'Copper House', city: '', phone: '', status: 'active', specialty: '', paymentTermsDays: 30, payableBalance: 0 })),
    dealers: ['dlr', 'dlr2'].map((id, index) => ({ id, code: 'CUS-' + index, name: index ? 'Other Customer' : 'City Fans', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 1e9,
      paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 })) } as ErpSeedData;
  data = postPartyOpening(data, { side: 'ar', partyId: 'dlr', date: '2026-10-01', amount: 50000 }, 'ob-c', OWNER, TODAY).data;
  data = postPartyOpening(data, { side: 'ap', partyId: 'sup', date: '2026-10-01', amount: 40000 }, 'ob-s', OWNER, TODAY).data;
  data = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup', supplierReference: 'B1', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'wire', quantity: 20, rate: 3000 }] }, 'bill').data;
  data = applyPurchaseAction(data, { kind: 'direct_invoice', date: '2026-11-03', supplierId: 'sup2', supplierReference: 'F1', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'wire', quantity: 1, rate: 3000 }] }, 'bill2').data;
  // Fans to sell, brought in as opening stock.
  data = applySale(stocked(data), { kind: 'invoice', date: '2026-11-05', dealerId: 'dlr', itemId: 'fan', quantity: 10, unitPrice: 8000, discount: 0 }, 'inv', { at: '2026-11-05T09:00:00Z', role: OWNER }).data;
  return data;
}
function stocked(data: ErpSeedData) {
  return applyStockAdjustment(data, { itemId: 'fan', direction: 'in', quantity: 20, openingRate: 5000, opening: true, reason: 'Opening', date: '2026-11-02' }, TODAY, 'open').next;
}
const pay = (data: ErpSeedData, input: Partial<DirectPaymentInput> = {}, id = 'd1', role: Parameters<typeof postDirectPayment>[3] = OWNER) =>
  postDirectPayment(data, { customerId: 'dlr', supplierId: 'sup', amount: 70000, date: '2026-12-01', reference: 'HBL 123', ...input }, id, role, TODAY);
const customer = (data: ErpSeedData) => data.dealers[0];
const supplier = (data: ErpSeedData) => data.suppliers[0];

test('one entry settles the customer and the supplier, oldest bills first, without touching cash or bank', () => {
  const before = book();
  assertBooksIntegrity(before, 'start', TODAY);
  const { data, reference } = pay(before);
  assertBooksIntegrity(data, 'direct payment', TODAY);
  assert.equal(reference, 'DIR-2026-001');
  assert.equal(data.journalEntries.length, before.journalEntries.length + 1, 'a single journal');
  assert.deepEqual(data.journalEntries[0].lines.map(line => [line.accountCode, line.debit, line.credit]), [['2010', 70000, 0], ['1100', 0, 70000]]);
  assert.deepEqual([customer(before).outstandingBalance, customer(data).outstandingBalance], [130000, 60000]);
  assert.deepEqual([supplier(before).payableBalance, supplier(data).payableBalance], [100000, 30000]);
  for (const code of ['1010', '1020']) assert.equal(balance(data, code), balance(before, code));
  assert.equal(moneyEntries(data, '2026-01-01', TODAY).length, 0, 'not listed as money that moved through cash or bank');
  // Opening balances were due first on both sides, then the invoice and the bill.
  assert.deepEqual(data.customerReceipts.map(row => [row.receiptNumber, row.amount, Boolean(row.manualInvoice)]), [['DIR-2026-001', 50000, true], ['DIR-2026-001', 20000, false]]);
  assert.deepEqual(data.payments.map(row => [row.voucherNo, row.amount, row.method]), [['DIR-2026-001', 40000, 'Paid by customer'], ['DIR-2026-001', 30000, 'Paid by customer']]);
  assert.equal(data.salesInvoices[0].paidAmount, 20000);
  const bill = data.purchaseInvoices.find(row => row.supplierId === 'sup')!;
  assert.deepEqual([bill.paidAmount, bill.status], [30000, 'partial']);
  assert.deepEqual(pendingCollections(data, TODAY).map(row => row.balance), [60000]);
  assert.equal(customer(data).overdueAmount, Math.max(0, customer(before).overdueAmount - 70000));
  assert.ok(openingSettled(data, data.partyOpenings!.find(row => row.id === 'ob-s')!));
});

test('both statements name the other party and close at the right balance', () => {
  const { data } = pay(book());
  const ar = partyStatement(partyActivity(data, 'ar').get('dlr')!, '2026-01-01', TODAY);
  const ap = partyStatement(partyActivity(data, 'ap').get('sup')!, '2026-01-01', TODAY);
  assert.deepEqual([ar.closing, ap.closing], [60000, 30000]);
  assert.equal(ar.lines.filter(line => line.reference === 'DIR-2026-001' && line.description.endsWith('paid to Copper House')).length, 2);
  assert.equal(ap.lines.filter(line => line.reference === 'DIR-2026-001' && line.description.endsWith('paid by City Fans')).length, 2);
});

test('reversing it from either list puts both accounts and every bill back', () => {
  const before = book();
  const { data, reference } = pay(before);
  for (const kind of ['customer_payment', 'supplier_payment'] as const) {
    const back = reversePosting(data, { kind, reference, reason: 'Wrong supplier', date: '2026-12-02' }, 'rev', OWNER).data;
    assertBooksIntegrity(back, 'reversed from ' + kind, TODAY);
    assert.equal(customer(back).outstandingBalance, 130000);
    assert.equal(supplier(back).payableBalance, 100000);
    assert.ok([...back.customerReceipts, ...back.payments].every(row => row.reversal));
    assert.deepEqual(back.salesInvoices.map(row => row.paidAmount), before.salesInvoices.map(row => row.paidAmount));
    assert.deepEqual(back.purchaseInvoices.map(row => [row.paidAmount, row.status]), before.purchaseInvoices.map(row => [row.paidAmount, row.status]));
    assert.deepEqual([billsTotal(customerOpenBills(back, 'dlr', TODAY)), billsTotal(supplierOpenBills(back, 'sup', TODAY))], [130000, 100000]);
    for (const again of ['customer_payment', 'supplier_payment'] as const) {
      assert.throws(() => reversePosting(back, { kind: again, reference, reason: 'Twice', date: '2026-12-03' }, 'rev2', OWNER), /only once/);
    }
    assert.equal(pay(back, { date: TODAY }, 'd2').reference, 'DIR-2026-002', 'a number is never used twice');
  }
});

test('a chosen bill is settled on its own, up to its balance', () => {
  const data = book();
  const invoice = data.salesInvoices[0];
  const bill = data.purchaseInvoices.find(row => row.supplierId === 'sup')!;
  const paid = pay(data, { customerBillId: invoice.id, supplierBillId: bill.id, amount: 60000 }).data;
  assertBooksIntegrity(paid, 'chosen bills', TODAY);
  assert.equal(paid.salesInvoices[0].paidAmount, 60000);
  assert.equal(paid.purchaseInvoices.find(row => row.id === bill.id)!.status, 'paid');
  assert.throws(() => pay(data, { supplierBillId: bill.id, amount: 60001 }), /has PKR 60,000 due\. Enter that amount or less, or leave the supplier bill out/);
  assert.throws(() => pay(data, { customerBillId: 'ob-c', amount: 50000.5 }), /has PKR 50,000 due/);
  assert.throws(() => pay(data, { customerBillId: 'missing' }), /customer bill is not open/);
});

test('without a bill the entry is still recorded, and what the bills do not need stays on account', () => {
  const before = book();
  const { data, reference } = pay(before, { amount: 150000 });
  assertBooksIntegrity(data, 'more than either side owes', TODAY);
  assert.deepEqual([customer(data).outstandingBalance, supplier(data).payableBalance], [-20000, -50000]);
  assert.deepEqual(data.customerReceipts.map(row => [row.invoiceNumber, row.amount]).at(-1), ['On account', 20000]);
  assert.deepEqual(data.payments.map(row => [row.linkedRef, row.amount]).at(-1), ['On account', 50000]);
  const ap = partyStatement(partyActivity(data, 'ap').get('sup')!, '2026-01-01', TODAY);
  assert.equal(ap.closing, -50000);
  assert.ok(ap.lines.some(line => line.description === 'Payment on account · paid by City Fans'));
  for (const kind of ['customer_payment', 'supplier_payment'] as const) {
    const back = reversePosting(data, { kind, reference, reason: 'x', date: '2026-12-02' }, 'rev', OWNER).data;
    assertBooksIntegrity(back, 'advance reversed', TODAY);
    assert.deepEqual([customer(back).outstandingBalance, supplier(back).payableBalance], [130000, 100000]);
    assert.deepEqual(back.salesInvoices.map(row => row.paidAmount), before.salesInvoices.map(row => row.paidAmount));
  }
});

test('it works for parties with no bills at all, and with a bill on one side only', () => {
  const data = { ...book(), suppliers: [...book().suppliers, { ...book().suppliers[0], id: 'new', code: 'SUP-9', name: 'New Supplier', payableBalance: 0 }] };
  const none = pay(data, { customerId: 'dlr2', supplierId: 'new', amount: 5000 }).data;
  assertBooksIntegrity(none, 'no bills', TODAY);
  assert.deepEqual([none.dealers[1].outstandingBalance, none.suppliers[2].payableBalance], [-5000, -5000]);
  const undone = reversePosting(none, { kind: 'supplier_payment', reference: 'DIR-2026-001', reason: 'x', date: TODAY }, 'rev', OWNER).data;
  assertBooksIntegrity(undone, 'no bills reversed', TODAY);
  assert.deepEqual([undone.dealers[1].outstandingBalance, undone.suppliers[2].payableBalance], [0, 0]);
  const invoice = data.salesInvoices[0];
  const mixed = pay(data, { customerBillId: invoice.id, supplierId: 'new', amount: 30000 }).data;
  assertBooksIntegrity(mixed, 'one bill', TODAY);
  assert.equal(mixed.salesInvoices[0].paidAmount, 30000);
  assert.equal(mixed.suppliers[2].payableBalance, -30000);
  // Dated before the bills existed, it settles none of them.
  const early = pay(data, { date: '2026-09-01', amount: 10000 }).data;
  assertBooksIntegrity(early, 'before the bills', TODAY);
  assert.ok(early.customerReceipts[0].onAccount && early.payments[0].onAccount);
});

test('it refuses what cannot be posted', () => {
  const data = book();
  for (const amount of [0, -5, NaN, 10.005]) assert.throws(() => pay(data, { amount }), /valid payment amount/);
  assert.throws(() => pay(data, { customerId: '' }), /Choose the customer/);
  assert.throws(() => pay(data, { supplierId: '' }), /Choose the supplier/);
  assert.throws(() => pay(data, { date: '2026-12-11' }), /in the future/);
  assert.throws(() => pay({ ...data, accountingClosedThrough: '2026-12-05' }), /closed through/);
  assert.throws(() => pay(data, {}, 'd1', 'dispatch_clerk'), /accounts approver/);
  const posted = pay(data).data;
  assert.throws(() => pay(posted), /already been posted/);
  // The other customer and supplier are never touched.
  assert.deepEqual([posted.dealers[1], posted.suppliers[1]], [data.dealers[1], data.suppliers[1]]);
});

test('it cannot be posted or reversed before later payments on the same bills', () => {
  const data = book();
  const later = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: data.salesInvoices[0].invoiceNumber, manualInvoice: false, amount: 1000, method: 'Cash', reference: '' }, 'cash', '2026-12-08').next;
  // Only the opening balance is still open to a payment dated before the 8th.
  assert.deepEqual(customerOpenBills(later, 'dlr', '2026-12-01').map(bill => bill.id), ['ob-c']);
  const posted = pay(data).data;
  const after = postCustomerPayment(posted, { dealerId: 'dlr', invoiceNumber: data.salesInvoices[0].invoiceNumber, manualInvoice: false, amount: 1000, method: 'Cash', reference: '' }, 'cash', '2026-12-08').next;
  assert.throws(() => reversePosting(after, { kind: 'customer_payment', reference: 'DIR-2026-001', reason: 'x', date: '2026-12-05' }, 'rev', OWNER), /precedes RCP-2026-001/);
  assertBooksIntegrity(reversePosting(after, { kind: 'customer_payment', reference: 'DIR-2026-001', reason: 'x', date: '2026-12-09' }, 'rev', OWNER).data, 'later reversal', TODAY);
});

test('reports keep it apart from cash and bank, and there is no bank line to reconcile', () => {
  const { data } = pay(book());
  const ctx = { data, start: '2026-01-01', end: TODAY, today: TODAY, role: OWNER } as unknown as Parameters<typeof runReport>[1];
  const collected = runReport(reportById('collections')!, ctx)!;
  assert.deepEqual(collected.stats!.map(stat => 'value' in stat ? stat.value : null), [70000, 0, 0, 0, 70000]);
  assert.equal(collected.rows[0].values.method, 'Paid to supplier · Copper House');
  const vouchers = runReport(reportById('payment_vouchers')!, ctx)!;
  assert.equal(vouchers.rows[0].values.status, 'no_bank_entry');
  assert.ok(canAccessEntryCollection('payments', OWNER));
  assert.equal(entryEditor(data, 'payments', data.payments[0].id, OWNER), undefined);
});

test('random direct, cash and reversed payments always leave the books exact', () => {
  let seed = 7;
  let advances = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let run = 0; run < 25; run++) {
    let data = applyCashbookEntry(book(), { kind: 'receipt', date: '2026-11-10', amount: 500000, cashCode: '1010', offsetCode: '3010', memo: 'Capital' }, 'cap', TODAY);
    for (let step = 0; step < 14; step++) {
      const id = run + '-' + step;
      const amount = Math.round(random() * 3000000 + 1) / 100;
      const roll = random();
      try {
        if (roll < 0.55) data = pay(data, { amount, date: TODAY }, id).data;
        else if (roll < 0.7) data = postSupplierPayment(data, { invoiceId: supplierOpenBills(data, 'sup', TODAY)[0]?.id ?? '', amount, method: 'Cash', date: TODAY }, id, OWNER).data;
        else {
          const direct = [...new Set(data.payments.filter(row => row.direct && !row.reversal).map(row => row.voucherNo))];
          if (direct.length) data = reversePosting(data, { kind: 'supplier_payment', reference: direct[Math.floor(random() * direct.length)], reason: 'test', date: TODAY }, id, OWNER).data;
        }
      } catch (error) {
        assert.match(String(error), /within its balance|enter a payment/);
      }
      assertBooksIntegrity(data, id, TODAY);
      // What is owed is the open bills less whatever stands on account.
      const onAccount = (rows: { amount: number; onAccount?: unknown; reversal?: unknown }[]) => sum(rows.filter(row => row.onAccount && !row.reversal).map(row => row.amount));
      assert.equal(sum([billsTotal(customerOpenBills(data, 'dlr', TODAY)), -onAccount(data.customerReceipts)]), customer(data).outstandingBalance);
      assert.equal(sum([billsTotal(supplierOpenBills(data, 'sup', TODAY)), -onAccount(data.payments)]), supplier(data).payableBalance);
      if (customer(data).outstandingBalance < 0) advances++;
    }
  }
  assert.ok(advances > 0, 'the run covers balances that turned into advances');
});
