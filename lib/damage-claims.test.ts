import assert from 'node:assert/strict';
import test from 'node:test';
import { assertBooksIntegrity } from './books-integrity';
import { postCustomerPayment } from './customer-payments';
import { cancelDamageClaim, damageChargeDue, damageClaimCost, damageClaimStatus, inspectDamageClaim, receiveDamageClaim, returnDamageClaim, settleDamageClaim } from './damage-claims';
import { createBlankLedger, type ErpSeedData } from './erp-seed';
import { buildCatalogItem, type NewItemInput } from './item-master';
import { partyActivity } from './party-ledger';
import { applyStockAdjustment } from './stock-adjustments';

const today = '2026-12-19';
const ITEMS: Record<string, NewItemInput> = {
  wire: { name: 'Copper wire', baseUnit: 'kg', status: 'active', reorderLevel: 0, profile: { kind: 'wire', subtype: 'enamelled_wire', location: 'Main store', tracking: 'spool', specs: { gaugeSystem: 'SWG', gauge: '29', diameter: '0.345', enamel: 'Grade 2' } } },
  fan: { name: 'Ceiling fan', baseUnit: 'pcs', status: 'active', reorderLevel: 0, profile: { kind: 'fan', subtype: 'finished_fan', location: 'FG', tracking: 'none', fanFamily: 'ceiling', specs: { model: 'D56', size: '56 in', finish: 'White', power: 'AC', technology: 'AC induction' } } },
};
const balance = (data: ErpSeedData, code: string) => data.accounts.find(account => account.code === code)?.balance ?? 0;
const item = (data: ErpSeedData, id: string) => data.items.find(row => row.id === id)!;

function ledger() {
  let data: ErpSeedData = createBlankLedger();
  for (const [id, input] of Object.entries(ITEMS)) data = { ...data, items: [...data.items, buildCatalogItem(data.items, input, id)] };
  data = { ...data, dealers: [{ id: 'dlr', code: 'CUS-1', name: 'Indus Fans', city: 'Multan', phone: '', status: 'active', territory: '', creditLimit: 1e9,
    paymentTermsDays: 30, customerType: 'dealer', outstandingBalance: 0, overdueAmount: 0 }] } as ErpSeedData;
  const open = (data: ErpSeedData, itemId: string, quantity: number, rate: number) =>
    applyStockAdjustment(data, { itemId, direction: 'in', quantity, openingRate: rate, opening: true, reason: 'Opening', date: '2026-12-01' }, today, 'open-' + itemId).next;
  return open(open(data, 'wire', 10, 2400), 'fan', 5, 6000);
}

const receive = (data: ErpSeedData, id = 'c1') => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 1, received: 'motor',
  complaint: 'Motor not running', receivedDate: '2026-12-10', invoiceNumber: 'INV-2026-001' }, id, 'dispatch_clerk', today);

test('a company fault: the motor is rewound from stock and the company bears the cost', () => {
  let { data, reference } = receive(ledger());
  assert.equal(reference, 'DC-2026-001');
  const claim = () => data.damageClaims!.find(row => row.id === 'c1')!;
  assert.equal(damageClaimStatus(claim()), 'received');
  // Receiving it changes no stock and no books: it is the customer's motor.
  assert.equal(item(data, 'fan').onHand, 5);
  assert.equal(data.journalEntries.length, 2);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [], charge: 0 }, 's1', 'owner_admin', today), /Inspect/);
  assert.throws(() => inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Winding burnt', fault: 'company' }, 'dispatch_clerk', today), /role/);

  data = inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Winding burnt: weak insulation', fault: 'company' }, 'production_supervisor', today);
  assert.equal(damageClaimStatus(claim()), 'inspected');
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 0.5 }], charge: 500 }, 's1', 'owner_admin', today), /customer's fault/);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 50 }], charge: 0 }, 's1', 'owner_admin', today), /free in stock/);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'fan', quantity: 1 }], charge: 0 }, 's1', 'owner_admin', today), /finished product/);

  ({ data } = settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 0.5 }], charge: 0, notes: 'Rewound' }, 's1', 'production_supervisor', today));
  assert.equal(damageClaimStatus(claim()), 'settled');
  assert.equal(item(data, 'wire').onHand, 9.5);
  assert.equal(damageClaimCost(claim()), 1200);
  assert.equal(balance(data, '5150'), 1200);
  assert.equal(balance(data, '1210'), 22800);
  assert.equal(balance(data, '1100'), 0);
  assert.equal(data.stockMovements[0].sourceType, 'damage_repair');
  assert.equal(data.stockMovements[0].sourceRef, 'DC-2026-001');
  assertBooksIntegrity(data, 'company fault', today);
  assert.throws(() => cancelDamageClaim(data, { claimId: 'c1', reason: 'x' }, 'owner_admin', today), /cannot be cancelled/);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [], charge: 0 }, 's2', 'owner_admin', today), /already settled/);

  data = returnDamageClaim(data, { claimId: 'c1', date: '2026-12-13', reference: 'Bilty 551' }, 'dispatch_clerk', today);
  assert.equal(damageClaimStatus(claim()), 'returned');
});

test('a customer fault: parts leave stock, and the dealer is billed and pays the repair charge', () => {
  let { data } = receive(ledger());
  data = inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Shaft bent: fan dropped', fault: 'customer' }, 'owner_admin', today);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 1 }], charge: 3000 }, 's1', 'production_supervisor', today), /owner or an accounts officer/);
  ({ data } = settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'repair', parts: [{ itemId: 'wire', quantity: 1 }], charge: 3000 }, 's1', 'accounts_officer', today));
  const claim = data.damageClaims![0];
  // The parts still cost the company; the charge is income and the dealer owes it.
  assert.equal(balance(data, '5150'), 2400);
  assert.equal(balance(data, '4150'), 3000);
  assert.equal(balance(data, '1100'), 3000);
  assert.equal(data.dealers[0].outstandingBalance, 3000);
  assert.equal(damageChargeDue(data, claim), 3000);
  const lines = partyActivity(data, 'ar').get('dlr')!;
  assert.deepEqual(lines.map(line => [line.reference, line.description, line.amount]), [['DC-2026-001', 'Repair charge', 3000]]);
  assertBooksIntegrity(data, 'customer billed', today);

  // The dealer pays against the claim number.
  assert.throws(() => postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: 'DC-2026-001', manualInvoice: true, amount: 3500, method: 'Cash', reference: '' }, 'r0', today), /still due/);
  const paid = postCustomerPayment(data, { dealerId: 'dlr', invoiceNumber: 'dc-2026-001', manualInvoice: true, amount: 2000, method: 'Cash', reference: '' }, 'r1', today);
  data = paid.next;
  assert.equal(damageChargeDue(data, claim), 1000);
  assert.equal(data.dealers[0].outstandingBalance, 1000);
  assert.equal(partyActivity(data, 'ar').get('dlr')!.find(line => line.reference === paid.reference)?.description, 'Payment on repair charge');
  assertBooksIntegrity(data, 'repair charge paid', today);
});

test('replacing a damaged fan gives a new unit from finished stock; unrepaired goods use nothing', () => {
  let { data } = receive(ledger());
  ({ data } = receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 2, received: 'complete_fan', complaint: 'Body cracked', receivedDate: '2026-12-10' }, 'c2', 'owner_admin', today));
  data = inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'Stator faulty from the factory', fault: 'company' }, 'owner_admin', today);
  data = inspectDamageClaim(data, { claimId: 'c2', date: '2026-12-11', finding: 'Cracked in transport by the dealer', fault: 'customer' }, 'owner_admin', today);
  ({ data } = settleDamageClaim(data, { claimId: 'c1', date: '2026-12-12', action: 'replace', parts: [], charge: 0 }, 's1', 'owner_admin', today));
  assert.equal(item(data, 'fan').onHand, 4);
  assert.equal(data.damageClaims!.find(row => row.id === 'c1')!.resolution!.replacementValue, 6000);
  assert.equal(balance(data, '1230'), 24000);
  assert.equal(balance(data, '5150'), 6000);
  assert.throws(() => settleDamageClaim(data, { claimId: 'c2', date: '2026-12-12', action: 'no_repair', parts: [{ itemId: 'wire', quantity: 1 }], charge: 0 }, 's2', 'owner_admin', today), /no parts/);
  // An inspection fee can be billed even when nothing is repaired.
  ({ data } = settleDamageClaim(data, { claimId: 'c2', date: '2026-12-12', action: 'no_repair', parts: [], charge: 500 }, 's2', 'owner_admin', today));
  assert.equal(balance(data, '4150'), 500);
  assert.equal(balance(data, '5150'), 6000);
  assertBooksIntegrity(data, 'replace and unrepaired', today);
});

test('a claim can be cancelled before it is settled, and dates must follow each other', () => {
  let { data } = receive(ledger());
  assert.throws(() => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'wire', quantity: 1, received: 'motor', complaint: 'x', receivedDate: today }, 'c9', 'owner_admin', today), /product/);
  assert.throws(() => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 1, received: 'motor', complaint: ' ', receivedDate: today }, 'c9', 'owner_admin', today), /complaint/);
  assert.throws(() => receiveDamageClaim(data, { dealerId: 'dlr', itemId: 'fan', quantity: 1, received: 'motor', complaint: 'x', receivedDate: '2026-12-20' }, 'c9', 'owner_admin', today), /future/);
  assert.throws(() => inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-09', finding: 'x', fault: 'company' }, 'owner_admin', today), /before the goods/);
  assert.throws(() => returnDamageClaim(data, { claimId: 'c1', date: today }, 'owner_admin', today), /Settle/);
  data = cancelDamageClaim(data, { claimId: 'c1', reason: 'Sent to the wrong factory' }, 'owner_admin', today);
  assert.equal(damageClaimStatus(data.damageClaims![0]), 'cancelled');
  assert.throws(() => inspectDamageClaim(data, { claimId: 'c1', date: '2026-12-11', finding: 'x', fault: 'company' }, 'owner_admin', today), /cancelled/);
});
