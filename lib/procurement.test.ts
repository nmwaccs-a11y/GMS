import assert from 'node:assert/strict';
import test from 'node:test';
import { paise } from './inventory-cost';
import { createInitialSeedData } from './erp-seed';
import { applyPurchaseAction, orderProgress, receiptInvoice } from './procurement';

const date = '2026-12-03';

test('one delivery can receive the same material against several purchase orders and an older reference', () => {
  const seed = createInitialSeedData();
  const first = seed.purchaseOrders.find(order => order.id === 'po-412')!;
  const second = { ...first, id: 'po-extra', poNumber: 'PO-EXTRA' };
  const initial = { ...seed, purchaseOrders: [second, ...seed.purchaseOrders] };
  const { data } = applyPurchaseAction(initial, { kind: 'direct_receipt', date, supplierId: first.supplierId,
    notes: '', labor: 0, additional: 0, lines: [
      { itemId: first.itemId, orderId: first.id, quantity: 10, rate: first.unitPrice },
      { itemId: first.itemId, orderId: second.id, quantity: 20, rate: second.unitPrice },
      { itemId: first.itemId, externalOrderReference: 'OLD-PO', quantity: 5, rate: 3000 },
    ] }, 'mixed');
  assert.equal(orderProgress(data, first).netReceived, 10);
  assert.equal(orderProgress(data, second).netReceived, 20);
  assert.ok(data.goodsReceipts.some(receipt => receipt.poNumber === 'OLD-PO' && receipt.deliveryId === 'mixed'));
});

test('a delivery without a recorded order receives multiple materials and can be billed once without receiving again', () => {
  const seed = createInitialSeedData();
  const received = applyPurchaseAction(seed, { kind: 'direct_receipt', date, supplierId: 'sup-chenab',
    externalOrderReference: 'OLD-PO-17', vehicleNumber: 'GJT-17', driverName: 'Delivery driver', notes: '',
    labor: 50, additional: 100, lines: [{ itemId: 'item-cu-26', quantity: 2.25, rate: 3200 },
      { itemId: 'item-stator-108', quantity: 3, rate: 620 }] }, 'delivery').data;
  assert.deepEqual(received.purchaseOrders, seed.purchaseOrders);
  assert.equal(received.purchaseInvoices, seed.purchaseInvoices);
  assert.equal(received.goodsReceipts[0].vehicleNumber, 'GJT-17');
  assert.equal(received.goodsReceipts[1].poNumber, 'OLD-PO-17');
  const invoiced = applyPurchaseAction(received, { kind: 'invoice', date,
    receiptId: received.goodsReceipts[0].id, supplierReference: 'BILL-17' }, 'bill').data;
  assert.equal(invoiced.purchaseInvoices[0].totalAmount, 9210);
  assert.equal(invoiced.purchaseInvoices[0].receiptNumbers?.length, 2);
  assert.equal(invoiced.items, received.items);
  assert.equal(invoiced.stockMovements, received.stockMovements);
  assert.throws(() => applyPurchaseAction(invoiced, { kind: 'invoice', date,
    receiptId: received.goodsReceipts[1].id, supplierReference: 'BILL-18' }, 'duplicate'), /already linked/);
});

test('direct invoice receives mixed units and clears the receipt accrual without creating an order', () => {
  const seed = createInitialSeedData();
  const action = { kind: 'direct_invoice' as const, date, supplierId: 'sup-chenab', supplierReference: 'OLD-BILL-42',
    externalOrderReference: 'OLD-PO-42', notes: 'Legacy order', labor: 50, additional: 100,
    lines: [{ itemId: 'item-cu-26', quantity: 2.25, rate: 3200 }, { itemId: 'item-stator-108', quantity: 3, rate: 620 }] };
  const { data } = applyPurchaseAction(seed, action, 'invoice');
  const invoice = data.purchaseInvoices[0];
  assert.equal(invoice.totalAmount, 9210);
  assert.deepEqual(data.purchaseOrders, seed.purchaseOrders);
  assert.equal(invoice.receiptNumbers?.length, 2);
  for (const receipt of data.goodsReceipts.slice(0, 2)) assert.equal(receiptInvoice(data, receipt)?.id, invoice.id);
  assert.equal(data.accounts.find(account => account.code === '2025')?.balance ?? 0, seed.accounts.find(account => account.code === '2025')?.balance ?? 0);
  assert.equal(data.stockMovements.slice(0, 2).reduce((sum, move) => sum + move.totalValue, 0), invoice.totalAmount);
  assert.throws(() => applyPurchaseAction(data, action, 'duplicate'), /already recorded/);
});

test('an invoice pulled from an open order fulfils only the received quantity', () => {
  const seed = createInitialSeedData();
  const order = seed.purchaseOrders.find(entry => entry.id === 'po-412')!;
  const { data } = applyPurchaseAction(seed, { kind: 'direct_invoice', date, supplierId: order.supplierId, orderId: order.id,
    supplierReference: 'ORDER-BILL-42', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: order.itemId, quantity: 25, rate: order.unitPrice }] }, 'pull');
  assert.equal(orderProgress(data, order).remaining, 175);
  assert.equal(data.goodsReceipts[0].poNumber, order.poNumber);
  assert.throws(() => applyPurchaseAction(data, { kind: 'invoice', date, receiptId: data.goodsReceipts[0].id, supplierReference: 'OTHER' }, 'duplicate'), /already linked/);
});

test('one debit note can return multiple receipts and validates the shared stock balance before posting', () => {
  const seed = createInitialSeedData();
  const receipt = seed.goodsReceipts[0];
  const second = { ...receipt, id: 'second-receipt', grnNumber: 'GRN-2026-999' };
  const initial = { ...seed, goodsReceipts: [...seed.goodsReceipts, second] };
  const lines = [
    { receiptId: receipt.id, quantity: 2, reason: 'Damaged in delivery' },
    { receiptId: second.id, quantity: 3, reason: 'Incorrect specification' },
  ];
  assert.throws(() => applyPurchaseAction(initial, { kind: 'return', date, lines: lines.map(line => ({ ...line, quantity: 400 })) }, 'invalid'), /enough stock/);
  assert.equal(initial.purchaseReturns?.length ?? 0, 0);
  const { data, reference } = applyPurchaseAction(initial, { kind: 'return', date, lines }, 'debit');
  assert.equal(data.purchaseReturns?.filter(entry => entry.number === reference).length, 2);
  assert.equal(data.items.find(item => item.id === receipt.itemId)?.onHand, 635);
  assert.equal(data.stockMovements.filter(move => move.sourceRef === reference && move.direction === 'out').length, 2);
  const journals = data.journalEntries.filter(entry => entry.sourceRef === reference);
  assert.equal(journals.length, 1);
  assert.equal(journals[0].lines.reduce((balance, line) => balance + line.debit - line.credit, 0), 0);
});

test('purchase order, partial receipt, invoice and return update the linked ledgers once', () => {
  const seed = createInitialSeedData();
  const itemId = 'item-stator-108';
  const item = seed.items.find((entry) => entry.id === itemId)!;
  const supplier = seed.suppliers.find((entry) => entry.id === 'sup-chenab')!;
  const order = applyPurchaseAction(seed, {
    kind: 'order', date, expectedDate: date, supplierId: supplier.id, itemId, quantity: 20, rate: 625,
  }, 'new-order');
  const receipt = applyPurchaseAction(order.data, {
    kind: 'receive', date, orderId: 'new-order', quantity: 12, freight: 100, notes: '',
  }, 'new-receipt');
  assert.equal(orderProgress(receipt.data, receipt.data.purchaseOrders[0]).remaining, 8);
  assert.equal(receipt.data.purchaseInvoices.length, seed.purchaseInvoices.length);
  assert.equal(receipt.data.suppliers.find(({ id }) => id === supplier.id)?.payableBalance, supplier.payableBalance);
  assert.equal(receipt.data.items.find(({ id }) => id === itemId)?.onHand, item.onHand + 12);
  assert.throws(() => applyPurchaseAction(receipt.data, {
    kind: 'receive', date, orderId: 'new-order', quantity: 9, freight: 0, notes: '',
  }, 'over-receipt'), /exceeds/);

  const invoice = applyPurchaseAction(receipt.data, { kind: 'invoice', date, receiptId: 'new-receipt', supplierReference: 'V-125' }, 'new-invoice');
  assert.equal(invoice.data.purchaseInvoices[0].totalAmount, 7600);
  assert.equal(invoice.data.stockMovements.length, receipt.data.stockMovements.length);
  assert.equal(invoice.data.suppliers.find(({ id }) => id === supplier.id)?.payableBalance, supplier.payableBalance + 7600);
  assert.throws(() => applyPurchaseAction(invoice.data, {
    kind: 'invoice', date, receiptId: 'new-receipt', supplierReference: 'V-126',
  }, 'duplicate'), /already linked/);

  const debit = applyPurchaseAction(invoice.data, { kind: 'return', date, receiptId: 'new-receipt', quantity: 2, reason: 'Damaged' }, 'new-return');
  assert.equal(debit.data.purchaseReturns?.[0].credit, 1250);
  assert.equal(debit.data.stockMovements[0].sourceType, 'purchase_return');
  assert.equal(debit.data.items.find(({ id }) => id === itemId)?.onHand, item.onHand + 10);
  assert.equal(debit.data.suppliers.find(({ id }) => id === supplier.id)?.payableBalance, supplier.payableBalance + 6350);
  assert.equal(orderProgress(debit.data, debit.data.purchaseOrders[0]).remaining, 10);
  for (const entry of debit.data.journalEntries.slice(0, 3)) {
    assert.equal(entry.lines.reduce((sum, line) => sum + paise(line.debit) - paise(line.credit), 0), 0);
  }
});

test('a return before invoicing reduces the invoice and retains delivery costs', () => {
  const receipt = applyPurchaseAction(createInitialSeedData(), {
    kind: 'receive', date, orderId: 'po-412', quantity: 10, gross: 12, tare: 2, freight: 100, notes: '',
  }, 'wire-receipt');
  const returned = applyPurchaseAction(receipt.data, { kind: 'return', date, receiptId: 'wire-receipt', quantity: 2, reason: 'Spool damaged' }, 'wire-return');
  const invoice = applyPurchaseAction(returned.data, { kind: 'invoice', date, receiptId: 'wire-receipt', supplierReference: 'WIRE-001' }, 'wire-invoice');
  assert.equal(invoice.data.purchaseInvoices[0].totalAmount, 8 * 3250 + 100);
  assert.equal(invoice.data.accounts.find(({ code }) => code === '2025')?.balance, 0);
});

test('a bill with no supplier number is numbered by the system, and a typed number is kept', () => {
  const bill = (data: ReturnType<typeof createInitialSeedData>, supplierReference: string, id: string) =>
    applyPurchaseAction(data, { kind: 'direct_invoice', date, supplierId: 'sup-chenab', supplierReference, notes: '', labor: 0, additional: 0,
      lines: [{ itemId: 'item-cu-26', quantity: 1, rate: 3200 }] }, id).data;
  let data = bill(createInitialSeedData(), '  ', 'first');
  assert.equal(data.purchaseInvoices[0].supplierReference, 'BILL-2026-001');
  data = bill(data, 'PRINTED-9', 'typed');
  assert.equal(data.purchaseInvoices[0].supplierReference, 'PRINTED-9');
  data = bill(data, '', 'second');
  assert.equal(data.purchaseInvoices[0].supplierReference, 'BILL-2026-002');

  const received = applyPurchaseAction(data, { kind: 'direct_receipt', date, supplierId: 'sup-chenab', notes: '', labor: 0, additional: 0,
    lines: [{ itemId: 'item-cu-26', quantity: 1, rate: 3200 }] }, 'delivery').data;
  const invoiced = applyPurchaseAction(received, { kind: 'invoice', date, receiptId: received.goodsReceipts[0].id, supplierReference: '' }, 'from-receipt').data;
  assert.equal(invoiced.purchaseInvoices[0].supplierReference, 'BILL-2026-003');
});
