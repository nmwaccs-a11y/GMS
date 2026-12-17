/**
 * Randomised costing audit. Runs many random sequences of purchases, supplier returns
 * (traced and manual), stock losses and gains, sales, customer returns, voids and
 * reversals, and after every step compares each item's stock value with an independent
 * moving-average calculation and with the ledger.
 *
 * Rules the oracle applies:
 *  - receipts come in at bill rate + freight; supplier returns leave at what was paid
 *    (rate + cumulative freight share), the freight share going to purchase variance;
 *  - losses, gains and sales move at the running average;
 *  - customer returns and voids bring fans back at the cost they left at;
 *  - a reversal restores the exact value the reversed document moved.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { allocatePaise, costTotal, itemCost, paise } from './inventory-cost';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { reversePosting } from './posting-reversals';
import { applyPurchaseAction } from './procurement';
import { applySale } from './sales';
import { applyStockAdjustment } from './stock-adjustments';

const owner = 'owner_admin' as const;
const DATE = '2026-11-03';
const ITEMS: Record<string, NewItemInput> = {
  wire: { name: 'Copper wire', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: { kind: 'wire', subtype: 'enamelled_wire', location: 'Main store', tracking: 'spool', specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } } },
  fan: { name: 'Ceiling fan', baseUnit: 'pcs', status: 'active', reorderLevel: 0, profile: { kind: 'fan', subtype: 'finished_fan', location: 'FG', tracking: 'none', fanFamily: 'ceiling', specs: { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' } } },
};

function rng(seed: number) {
  let state = seed >>> 0;
  const next = () => { state = (state * 1664525 + 1013904223) >>> 0; return state / 2 ** 32; };
  return { next, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), pick: <T>(rows: T[]) => rows[Math.floor(next() * rows.length)] };
}

type Receipt = { id: string; qty: number; rate: number; freight: number; returned: number; returns: { ref: string; value: number }[] };
type Sale = { id: string; qty: number; cost: number; returned: number; returnedCost: number; delivered: boolean; voided: boolean };

function setup() {
  let data: ErpSeedData = createBlankLedger();
  for (const [id, input] of Object.entries(ITEMS)) data = { ...data, items: [...data.items, buildCatalogItem(data.items, input, id)] };
  data = { ...data,
    suppliers: [{ id: 'sup', code: 'SUP-1', name: 'S', city: '', phone: '', status: 'active', specialty: '', paymentTermsDays: 30, payableBalance: 0 }],
    dealers: [{ id: 'dlr', code: 'CUS-1', name: 'D', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 1e12, paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] };
  data = applyStockAdjustment(data, { itemId: 'wire', direction: 'in', quantity: 20, openingRate: 3000, opening: true, reason: 'Opening', date: '2026-11-02' }, '2026-11-30', 'ow').next;
  data = applyStockAdjustment(data, { itemId: 'fan', direction: 'in', quantity: 20, openingRate: 1500, opening: true, reason: 'Opening', date: '2026-11-02' }, '2026-11-30', 'of').next;
  return data;
}

function checkBooks(data: ErpSeedData, oracle: Record<string, number>, where: string) {
  const balance = (code: string) => paise(data.accounts.find(account => account.code === code)?.balance ?? 0);
  const net = data.journalEntries.reduce((sum, entry) => sum + entry.lines.reduce((s, line) => s + paise(line.debit) - paise(line.credit), 0), 0);
  assert.equal(net, 0, where + ': journals do not balance');
  for (const [id, code] of [['wire', '1210'], ['fan', '1230']] as const) {
    const item = data.items.find(row => row.id === id)!;
    const value = costTotal(itemCost(item));
    const moved = data.stockMovements.filter(move => move.itemId === id).reduce((sum, move) =>
      sum + (move.sourceType === 'quality_hold' || move.sourceType === 'quality_release' ? 0 : (move.direction === 'in' ? 1 : -1) * paise(move.totalValue)), 0);
    assert.equal(balance(code), value, where + ': ' + code + ' differs from ' + id + ' stock value');
    assert.equal(moved, value, where + ': ' + id + ' movement log differs from stock value');
    assert.ok(Math.abs(value - oracle[id]) <= 2, where + ': ' + id + ' value ' + value / 100 + ' but expected ' + oracle[id] / 100);
  }
}

test('random purchase, return, sale and reversal sequences keep stock at the right cost', () => {
  const runs = Number(process.env.FUZZ_RUNS) || 300;
  let steps = 0;
  for (let seed = 1; seed <= runs; seed++) {
    const r = rng(seed);
    let data = setup();
    const oracle: Record<string, number> = { wire: paise(20 * 3000), fan: paise(20 * 1500) };
    const receipts: Receipt[] = [];
    const sales: Sale[] = [];
    const reversible: { ref: string; kind: 'purchase_return' | 'sales_return'; item: string; delta: number }[] = [];
    const qty = (id: string) => data.items.find(row => row.id === id)!.onHand;
    const avgTake = (id: string, q: number) => q >= qty(id) ? oracle[id] : allocatePaise(oracle[id], q, qty(id));
    let n = 0;
    for (let step = 0; step < 25; step++) {
      const id = String(seed) + '-' + step;
      const where = 'seed ' + seed + ' step ' + step;
      const action = r.int(0, 9);
      try {
        if (action <= 1) { // supplier bill
          const q = r.int(1, 200), rate = r.int(2500, 4500) + r.pick([0, 0.5, 0.33]), freight = r.pick([0, 0, 150, 333.33]);
          data = applyPurchaseAction(data, { kind: 'direct_invoice', date: DATE, supplierId: 'sup', supplierReference: 'B' + id, notes: '', labor: 0, additional: freight,
            lines: [{ itemId: 'wire', quantity: q, rate }] }, 'bill-' + id).data;
          const receipt = data.goodsReceipts.find(row => row.id === 'bill-' + id + '-receipt-0')!;
          oracle.wire += paise(Math.round(q * rate * 100) / 100) + paise(freight);
          receipts.push({ id: receipt.id, qty: q, rate, freight, returned: 0, returns: [] });
        } else if (action === 2) { // traced supplier return
          const open = receipts.filter(row => row.returned < row.qty);
          if (!open.length || qty('wire') <= 1) continue;
          const receipt = r.pick(open);
          const q = Math.min(r.int(1, receipt.qty - receipt.returned), Math.floor(qty('wire')) - 1);
          if (q <= 0) continue;
          const result = applyPurchaseAction(data, { kind: 'return', date: DATE, receiptId: receipt.id, quantity: q, reason: 'x' }, 'ret-' + id);
          const share = allocatePaise(paise(receipt.freight), receipt.returned + q, receipt.qty) - allocatePaise(paise(receipt.freight), receipt.returned, receipt.qty);
          const value = Math.min(oracle.wire, paise(receipt.rate * q) + share);
          data = result.data; oracle.wire -= value; receipt.returned += q;
          reversible.push({ ref: result.reference, kind: 'purchase_return', item: 'wire', delta: value });
        } else if (action === 3) { // manual supplier return
          if (qty('wire') <= 1) continue;
          const q = r.int(1, Math.floor(qty('wire')) - 1), rate = r.int(2500, 4500);
          data = applyPurchaseAction(data, { kind: 'return', date: DATE, quantity: q, reason: 'x', manual: { partyId: 'sup', itemId: 'wire', reference: 'OLD-' + id, rate } }, 'mret-' + id).data;
          oracle.wire -= Math.min(oracle.wire, paise(rate * q));
        } else if (action === 4) { // stock loss or gain
          const item = r.pick(['wire', 'fan']);
          if (qty(item) <= 0) continue;
          const direction = r.pick(['in', 'out'] as const);
          const q = direction === 'out' ? r.int(1, Math.max(1, Math.floor(qty(item)))) : r.int(1, 10);
          if (direction === 'out' && q > qty(item)) continue;
          const rate = data.items.find(row => row.id === item)!.weightedAvgCost;
          const delta = direction === 'in' ? paise(q * rate) : -avgTake(item, q);
          data = applyStockAdjustment(data, { itemId: item, direction, quantity: q, reason: 'count', date: DATE }, '2026-11-30', 'adj-' + id).next;
          oracle[item] += delta;
        } else if (action <= 6) { // sale
          if (qty('fan') < 1) continue;
          const q = r.int(1, Math.floor(qty('fan')));
          const cost = avgTake('fan', q);
          data = applySale(data, { kind: 'invoice', date: DATE, dealerId: 'dlr', itemId: 'fan', quantity: q, unitPrice: r.int(4000, 7000), discount: r.pick([0, 0, 99.99]) }, 'inv-' + id, { at: DATE + 'T09:00:00Z', role: owner }).data;
          const invoice = data.salesInvoices.find(row => row.id === 'inv-' + id)!;
          const delivered = r.next() < 0.7;
          if (delivered) data = { ...data, dispatches: data.dispatches.map(row => row.invoiceNumber === invoice.invoiceNumber ? { ...row, status: 'delivered' as const } : row) };
          oracle.fan -= cost;
          sales.push({ id: invoice.id, qty: q, cost, returned: 0, returnedCost: 0, delivered, voided: false });
        } else if (action === 7) { // customer return
          const open = sales.filter(row => row.delivered && row.returned < row.qty);
          if (!open.length) continue;
          const sale = r.pick(open);
          const q = r.int(1, sale.qty - sale.returned);
          const result = applySale(data, { kind: 'return', date: DATE, invoiceId: sale.id, lineIndex: 0, quantity: q, reason: 'x' }, 'sr-' + id, { at: DATE + 'T09:00:00Z', role: owner });
          const total = allocatePaise(sale.cost, sale.returned + q, sale.qty);
          const value = total - sale.returnedCost;
          data = result.data; oracle.fan += value; sale.returned += q; sale.returnedCost = total;
          reversible.push({ ref: result.reference, kind: 'sales_return', item: 'fan', delta: -value });
        } else if (action === 8) { // void an undelivered invoice
          const open = sales.filter(row => !row.delivered && !row.voided && !row.returned);
          if (!open.length) continue;
          const sale = r.pick(open);
          data = applySale(data, { kind: 'void_invoice', date: DATE, invoiceId: sale.id, reason: 'x' }, 'void-' + id, { at: DATE + 'T09:00:00Z', role: owner }).data;
          oracle.fan += sale.cost; sale.voided = true;
        } else { // reverse the latest return
          const last = reversible.pop();
          if (!last) continue;
          if (last.delta < 0 && qty('fan') < 1) { reversible.push(last); continue; }
          try {
            data = reversePosting(data, { kind: last.kind, reference: last.ref, date: DATE, reason: 'x' }, 'rev-' + id, owner).data;
            oracle[last.item] += last.delta;
            if (last.kind === 'purchase_return') for (const receipt of receipts) receipt.returned = receipt.returned; // traced quantity stays booked as returned=false below
          } catch (error) {
            if (!/later stock activity|stock/i.test((error as Error).message)) throw error;
            continue;
          }
          if (last.kind === 'purchase_return') {
            // The reversed return frees its quantity again; keep the oracle's returned count in step.
            const reversedReturn = data.purchaseReturns?.find(row => row.number === last.ref);
            const receipt = receipts.find(row => row.id === reversedReturn?.receiptId);
            if (receipt && reversedReturn) receipt.returned -= reversedReturn.quantity;
          } else {
            const reversedReturn = data.salesReturns?.find(row => row.number === last.ref);
            const sale = sales.find(row => row.id === reversedReturn?.invoiceId);
            if (sale && reversedReturn) { sale.returned -= reversedReturn.quantity; sale.returnedCost = allocatePaise(sale.cost, sale.returned, sale.qty); }
          }
        }
      } catch (error) {
        throw new Error(where + ' action ' + action + ': ' + (error as Error).message);
      }
      if (process.env.TRACE === String(seed)) console.log(where, "action", action, "fan", qty("fan"), costTotal(itemCost(data.items.find(row => row.id === "fan")!)), "oracle", oracle.fan, "wire", qty("wire"), costTotal(itemCost(data.items.find(row => row.id === "wire")!)), "oracle", oracle.wire);
      n++;
      checkBooks(data, oracle, where + ' action ' + action);
    }
    steps += n;
  }
  assert.ok(steps > runs * 10, 'enough steps ran: ' + steps);
});
