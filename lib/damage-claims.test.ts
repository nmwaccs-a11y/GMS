import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBooksIntegrity } from './books-integrity';
import { postCustomerPayment } from './customer-payments';
import {
  cancelDamageClaim, claimHeldReturns, damageChargeDue, damageClaimCost, damageClaimSale, damageClaimStatus, heldReturnsWithoutClaim, inspectDamageClaim,
  receiveDamageClaim, recipeParts, returnDamageClaim, settleDamageClaim,
} from './damage-claims';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { partyActivity } from './party-ledger';
import { reversePosting } from './posting-reversals';
import { applySale } from './sales';
import { damageClaimDocument } from './print-damage';
import { postedProfitAndLoss } from './posted-reports';
import { applyStockAdjustment } from './stock-adjustments';

const today = '2026-12-19';
const ITEMS: Record<string, NewItemInput> = {
  wire: { name: 'Copper wire', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: { kind: 'wire', subtype: 'enamelled_wire', location: 'Main store', tracking: 'spool', specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } } },
  fan: { name: 'Ceiling fan', baseUnit: 'pcs', status: 'active', reorderLevel: 0, profile: { kind: 'fan', subtype: 'finished_fan', location: 'FG', tracking: 'none', fanFamily: 'ceiling', specs: { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' } } },
};
const balance = (data: ErpSeedData, code: string) => data.accounts.find(account => account.code === code)?.balance ?? 0;
const item = (data: ErpSeedData, id: string) => data.items.find(row => row.id === id)!;
const at = (date: string) => ({ at: date + 'T09:00:00Z', role: 'owner_admin' as const });

function ledger() {
  let data: ErpSeedData = createBlankLedger();
  for (const [id, input] of Object.entries(ITEMS)) data = { ...data, items: [...data.items, buildCatalogItem(data.items, input, id)] };
  data = { ...data, dealers: [{ id: 'dlr', code: 'CUS-1', name: 'Indus Fans', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 1e9,
    paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] } as ErpSeedData;
  const open = (data: ErpSeedData, itemId: string, quantity: number, rate: number) =>
    applyStockAdjustment(data, { itemId, direction: 'in', quantity, openingRate: rate, opening: true, reason: 'Opening', date: '2026-12-01' }, today, 'open-' + itemId).next;
  data = open(open(data, 'wire', 10, 2400), 'fan', 5, 6000);
  // The fan's recipe uses copper wire.
  return { ...data, boms: [{ id: 'bom-fan', code: 'BOM-FAN', parentItemId: 'fan', level: 2, revision: 'A', status: 'active', effectiveDate: '2026-12-01', notes: '',
    lines: [{ id: 'l1', componentItemId: 'wire', qtyPerParent: 0.4, unit: 'kg', consumptionMode: 'actual_issue', allowancePct: 0 }] }] } as ErpSeedData;
}

const receive = (data: ErpSeedData, id = 'c1') => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 1, received: 'motor',
  complaint: 'Motor not running', receivedDate: '2026-12-10', invoiceNumber: 'INV-2026-001' }, id, 'dispatch_clerk', today);

test('a company fault: the motor is rewound from stock and the company bears the cost', () => {
  let { data, reference } = receive(ledger());
  assert.equal(reference, 'DC-2026-001');
  const claim = () => data.damageClaims!.find(row => row.id === 'c1')!;
  assert.equal(damageClaimStatus(claim()), 'received');
  assert.equal(item(data, 'fan').onHand, 5, 'the customer\'s motor is not our stock');
  assert.deepEqual(recipeParts(data, 'fan').map(group => [group.label, group.parts.map(part => [part.item.id, part.perUnit])]), [['Product parts', [['wire', 0.4]]]]);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [] }, 's1', 'owner_admin', today), /Inspect/);
  assert.throws(() => inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Winding burnt', fault: 'company' }, 'dispatch_clerk', today), /role/);

  data = inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Winding burnt: weak insulation', fault: 'company' }, 'production_supervisor', today);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'restock', parts: [] }, 's1', 'owner_admin', today), /repaired, replaced/);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 50 }] }, 's1', 'owner_admin', today), /free in stock/);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'fan', quantity: 1 }] }, 's1', 'owner_admin', today), /finished product/);

  // A company fault is never billed, even if rates are sent.
  const result = settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 0.5, billRate: 5000 }], labour: 800, notes: 'Rewound' }, 's1', 'production_supervisor', today);
  data = result.data;
  assert.equal(result.reference, 'DC-2026-001');
  assert.equal(claim().resolution!.charge, 0);
  assert.equal(claim().resolution!.invoice, undefined);
  assert.equal(item(data, 'wire').onHand, 9.5);
  assert.equal(damageClaimCost(claim()), 1200);
  assert.equal(balance(data, '5150'), 1200);
  assert.equal(balance(data, '1100'), 0);
  assert.equal(data.stockMovements[0].sourceType, 'damage_repair');
  assertBooksIntegrity(data, 'company fault', today);
  const note = damageClaimDocument(data, claim());
  assert.equal(note.title, 'Warranty repair note');
  assert.equal(note.total.value, 'PKR 0');
  assert.throws(() => cancelDamageClaim(data, { claimId: 'c1', reason: 'x' }, 'owner_admin', today), /cannot be cancelled/);
  data = returnDamageClaim(data, { claimId: 'c1', date: '2026-12-13', reference: 'Bilty 551' }, 'dispatch_clerk', today);
  assert.equal(damageClaimStatus(claim()), 'returned');
});

test('a customer fault: damaged parts are billed on a damage invoice with labour, and the dealer pays it', () => {
  let { data } = receive(ledger());
  data = inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Shaft bent: fan dropped', fault: 'customer' }, 'owner_admin', today);
  const input = { claimId: 'c1', date: '2026-12-12', action: 'repair' as const, parts: [{ itemId: 'wire', quantity: 0.4, billRate: 3000 }], labour: 1500 };
  assert.throws(() => settleDamageClaim(data, input, 's1', 'production_supervisor', today), /owner or an accounts officer/);
  const result = settleDamageClaim(data, input, 's1', 'accounts_officer', today);
  data = result.data;
  const claim = data.damageClaims![0];
  assert.equal(result.reference, 'DI-2026-001');
  assert.deepEqual(claim.resolution!.invoice!.lines.map(line => [line.description, line.quantity, line.rate, line.amount]),
    [['Copper wire', 0.4, 3000, 1200], ['Labour and service', 1, 1500, 1500]]);
  assert.equal(claim.resolution!.charge, 2700);
  // The parts still cost the company at stock cost; the bill is income and the dealer owes it.
  assert.equal(balance(data, '5150'), 960);
  assert.equal(balance(data, '4150'), 2700);
  assert.equal(balance(data, '1100'), 2700);
  assert.equal(data.dealers[0].outstandingBalance, 2700);
  assert.deepEqual(partyActivity(data, 'ar').get('dlr')!.map(line => [line.reference, line.amount]), [['DI-2026-001', 2700]]);
  assertBooksIntegrity(data, 'customer billed', today);
  // The profit and loss keeps repair charges and repair cost apart from product sales.
  const pl = postedProfitAndLoss(data, '2026-12-01', today);
  assert.deepEqual([pl.netSales, pl.repairIncome, pl.productCogs, pl.repairCogs, pl.totalCogs, pl.grossProfit], [0, 2700, 0, 960, 960, 1740]);
  // The printed damage invoice lists the billed parts and labour, and the amount due.
  const paper = damageClaimDocument(data, claim);
  assert.equal(paper.title, 'Damage invoice');
  assert.equal(paper.reference, 'DI-2026-001');
  assert.ok('lines' in paper && paper.lines.map(line => line.material).join() === 'Copper wire,Labour and service');
  assert.equal(paper.total.value, 'PKR 2,700');

  // The dealer pays against the damage invoice number (or the claim number).
  assert.throws(() => postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: 'DI-2026-001', manualInvoice: true, amount: 3000, method: 'Cash', reference: '' }, 'r0', today), /still due/);
  data = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: 'di-2026-001', manualInvoice: true, amount: 2000, method: 'Cash', reference: '' }, 'r1', today).next;
  data = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: 'DC-2026-001', manualInvoice: true, amount: 700, method: 'Cash', reference: '' }, 'r2', today).next;
  assert.equal(damageChargeDue(data, claim), 0);
  assert.equal(data.dealers[0].outstandingBalance, 0);
  assertBooksIntegrity(data, 'damage invoice paid', today);
});

test('replacing a damaged fan gives a new unit; a customer at fault can be billed for it', () => {
  let { data } = receive(ledger());
  ({ data } = receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 2, received: 'complete_fan', complaint: 'Body cracked', receivedDate: '2026-12-10' }, 'c2', 'owner_admin', today));
  data = inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Stator faulty from the factory', fault: 'company' }, 'owner_admin', today);
  data = inspectDamageClaim(data, { claimId: 'c2', date: '2026-12-11', finding: 'Cracked in transport by the dealer', fault: 'customer' }, 'owner_admin', today);
  ({ data } = settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'replace', parts: [] }, 's1', 'owner_admin', today));
  assert.equal(item(data, 'fan').onHand, 4);
  assert.equal(balance(data, '5150'), 6000);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c2', date: '2026-12-12', action: 'no_repair', parts: [{ itemId: 'wire', quantity: 1 }] }, 's2', 'owner_admin', today), /no parts/);
  ({ data } = settleDamageClaim(data, { claimId: 'c2', date: '2026-12-12', action: 'replace', parts: [], unitBillRate: 4500 }, 's2', 'owner_admin', today));
  assert.equal(item(data, 'fan').onHand, 2);
  assert.equal(data.damageClaims!.find(row => row.id === 'c2')!.resolution!.charge, 9000);
  assert.equal(balance(data, '4150'), 9000);
  assertBooksIntegrity(data, 'replacements', today);
});

test('a sales return held for inspection opens a claim; the unit is restocked or scrapped', () => {
  let data = ledger();
  data = applySale(data, { kind: 'invoice', date: '2026-12-02', dealerId: 'dlr', itemId: 'fan', quantity: 4, unitPrice: 9000, discount: 0 }, 'inv', at('2026-12-02')).data;
  const sold = data.salesInvoices[0];
  assert.equal(damageClaimSale(data, { invoiceNumber: sold.invoiceNumber, dealerId: 'dlr', receivedDate: '2027-03-01' })?.months, 2);
  data = applySale(data, { kind: 'return', date: '2026-12-10', quantity: 2, reason: 'Not working', condition: 'quarantine',
    manual: { partyId: 'dlr', itemId: 'fan', reference: 'OLD-7', rate: 9000 } }, 'sr1', at('2026-12-10')).data;
  data = applySale(data, { kind: 'return', date: '2026-12-10', quantity: 1, reason: 'Noisy', condition: 'quarantine',
    manual: { partyId: 'dlr', itemId: 'fan', reference: 'OLD-8', rate: 9000 } }, 'sr2', at('2026-12-10')).data;
  assert.equal(item(data, 'fan').heldQty, 3);
  const claims = data.damageClaims!;
  assert.equal(claims.length, 2);
  const [second, first] = claims;
  assert.deepEqual([first.number, first.quantity, first.source?.salesReturnNumber, first.complaint], ['DC-2026-001', 2, data.salesReturns!.find(row => row.id === 'sr1')!.number, 'Not working']);
  assert.equal(heldReturnsWithoutClaim(data).length, 0);
  assertBooksIntegrity(data, 'held returns', today);
  assert.throws(() => cancelDamageClaim(data, { claimId: first.id, reason: 'x' }, 'owner_admin', today), /Reverse that return/);

  // Company fault: rewound and put back into saleable stock.
  data = inspectDamageClaim(data, { claimId: first.id, date: '2026-12-11', finding: 'Capacitor failed', fault: 'company' }, 'owner_admin', today);
  assert.throws(() => settleDamageClaim(data, { claimId: first.id, date: '2026-12-12', action: 'repair', parts: [] }, 's1', 'owner_admin', today), /restocked/);
  ({ data } = settleDamageClaim(data, { claimId: first.id, date: '2026-12-12', action: 'restock', parts: [{ itemId: 'wire', quantity: 0.8 }] }, 's1', 'owner_admin', today));
  assert.equal(item(data, 'fan').heldQty, 1);
  assert.equal(item(data, 'fan').onHand, 4);
  assert.equal(damageClaimStatus(data.damageClaims!.find(row => row.id === first.id)!), 'closed');
  assert.throws(() => returnDamageClaim(data, { claimId: first.id, date: today }, 'owner_admin', today), /stays with the company/);
  assertBooksIntegrity(data, 'restocked', today);

  // Customer fault: beyond repair, written off, and the dealer billed for it.
  data = inspectDamageClaim(data, { claimId: second.id, date: '2026-12-11', finding: 'Burnt by wrong voltage', fault: 'customer' }, 'owner_admin', today);
  ({ data } = settleDamageClaim(data, { claimId: second.id, date: '2026-12-12', action: 'scrap', parts: [], unitBillRate: 5000, labour: 0 }, 's2', 'owner_admin', today));
  assert.equal(item(data, 'fan').heldQty, 0);
  assert.equal(item(data, 'fan').onHand, 3);
  const scrapped = data.damageClaims!.find(row => row.id === second.id)!;
  assert.equal(scrapped.resolution!.scrapValue, 6000);
  assert.equal(scrapped.resolution!.charge, 5000);
  assertBooksIntegrity(data, 'scrapped', today);
  assert.throws(() => reversePosting(data, { kind: 'sales_return', reference: data.salesReturns!.find(row => row.id === 'sr2')!.number, reason: 'x', date: today }, 'rv', 'owner_admin'), /cannot be reversed/);
});

test('older held returns are brought into claims, and reversing a return cancels its open claim', () => {
  let data = ledger();
  data = applySale(data, { kind: 'return', date: '2026-12-10', quantity: 1, reason: 'Dead', condition: 'quarantine',
    manual: { partyId: 'dlr', itemId: 'fan', reference: 'OLD-9', rate: 9000 } }, 'sr1', at('2026-12-10')).data;
  // As if posted before claims existed.
  data = { ...data, damageClaims: [] };
  assert.equal(heldReturnsWithoutClaim(data).length, 1);
  const result = claimHeldReturns(data, 'owner_admin');
  assert.deepEqual(result.opened, ['DC-2026-001']);
  data = result.data;
  assert.equal(heldReturnsWithoutClaim(data).length, 0);
  assert.deepEqual(claimHeldReturns(data, 'owner_admin').opened, []);
  data = reversePosting(data, { kind: 'sales_return', reference: data.salesReturns![0].number, reason: 'Entered twice', date: today }, 'rv', 'owner_admin').data;
  assert.equal(damageClaimStatus(data.damageClaims![0]), 'cancelled');
  assertBooksIntegrity(data, 'reversed', today);
});

test('claims check dates, products and complaints', () => {
  const { data } = receive(ledger());
  assert.throws(() => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'wire', quantity: 1, received: 'motor', complaint: 'x', receivedDate: today }, 'c9', 'owner_admin', today), /product/);
  assert.throws(() => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 1, received: 'motor', complaint: ' ', receivedDate: today }, 'c9', 'owner_admin', today), /complaint/);
  assert.throws(() => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 1, received: 'motor', complaint: 'x', receivedDate: '2026-12-20' }, 'c9', 'owner_admin', today), /future/);
  assert.throws(() => inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-09', finding: 'x', fault: 'company' }, 'owner_admin', today), /before the goods/);
  assert.throws(() => returnDamageClaim(data, { claimId: 'c1', date: today }, 'owner_admin', today), /Settle/);
  const cancelled = cancelDamageClaim(data, { claimId: 'c1', reason: 'Sent to the wrong factory' }, 'owner_admin', today);
  assert.equal(damageClaimStatus(cancelled.damageClaims![0]), 'cancelled');
});
