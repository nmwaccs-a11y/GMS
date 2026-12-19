import { formatQty } from '@/lib/erp-engine';
import type { ErpSeedData } from '@/lib/erp-seed';
import type { DamageClaim } from '@/lib/erp-types';
import { DAMAGE_ACTION_LABEL, DAMAGE_FAULT_LABEL, DAMAGE_RECEIVED_LABEL, damageChargeDue, damageClaimCost } from '@/lib/damage-claims';
import { purchaseMoney as money, type PurchaseDocument } from '@/lib/print-purchase';

const field = (label: string, value: string) => ({ label, value });

/**
 * The paper for a settled claim. A customer at fault gets a damage invoice: the damaged parts at the billed
 * rate, labour, and the amount due. A company fault gets a warranty repair note listing the parts replaced
 * free of charge.
 */
export function damageClaimDocument(data: ErpSeedData, claim: DamageClaim): PurchaseDocument {
  const resolution = claim.resolution!;
  const invoice = resolution.invoice;
  const product = data.items.find(row => row.id === claim.itemId);
  const item = (id: string) => data.items.find(row => row.id === id);
  const details = [
    field('Damage claim', claim.number),
    field('Product', formatQty(claim.quantity) + ' × ' + (product?.name ?? 'product') + ' · ' + DAMAGE_RECEIVED_LABEL[claim.received]),
    field('Received', claim.receivedDate + (claim.source ? ' · sales return ' + claim.source.salesReturnNumber : '')),
    ...(claim.invoiceNumber ? [field('Sale invoice', claim.invoiceNumber)] : []),
    field('Complaint', claim.complaint),
    ...(claim.inspection ? [field('Inspection found', claim.inspection.finding), field('Fault', DAMAGE_FAULT_LABEL[claim.inspection.fault])] : []),
    field('Action', DAMAGE_ACTION_LABEL[resolution.action]),
  ];
  if (invoice) {
    const due = damageChargeDue(data, claim);
    return {
      title: 'Damage invoice', reference: invoice.number, date: resolution.date, partyLabel: 'Bill to', itemLabel: 'Damaged part',
      supplier: data.dealers.find(row => row.id === claim.dealerId), details,
      lines: invoice.lines.map(line => ({ material: line.description, sku: line.itemId ? item(line.itemId)?.sku : undefined,
        quantity: line.unit === 'job' ? '1' : formatQty(line.quantity, line.unit), rate: money(line.rate), amount: money(line.amount) })),
      breakdown: [field('Invoice total', money(resolution.charge)), ...(due < resolution.charge ? [field('Paid', money(resolution.charge - due))] : [])],
      total: field('Amount due', money(due)),
      note: field('Why this is charged', 'Inspection found the damage was caused by handling or use, not by a manufacturing fault. '
        + 'Repairs of such damage are billed as per our terms.' + (resolution.notes ? '\n' + resolution.notes : '')),
      signature: 'Inspected and approved by',
    };
  }
  const lines = [
    ...resolution.parts.map(part => ({ material: item(part.itemId)?.name ?? 'Part', sku: item(part.itemId)?.sku,
      quantity: formatQty(part.quantity, item(part.itemId)?.baseUnit), rate: 'Free', amount: money(0) })),
    ...(resolution.action === 'replace' ? [{ material: (product?.name ?? 'Product') + ' · new unit', sku: product?.sku, quantity: formatQty(claim.quantity), rate: 'Free', amount: money(0) }] : []),
  ];
  return {
    title: claim.inspection?.fault === 'company' ? 'Warranty repair note' : 'Repair note', reference: claim.number, date: resolution.date,
    partyLabel: 'Customer', itemLabel: 'Part replaced', supplier: data.dealers.find(row => row.id === claim.dealerId), details,
    lines: lines.length ? lines : [{ material: resolution.action === 'no_repair' ? 'No repair carried out' : 'Inspection and service', quantity: '—', rate: '—', amount: money(0) }],
    total: field('Charged to customer', money(0)),
    note: field('Note', (claim.inspection?.fault === 'company' ? 'Covered under the company guarantee. Cost borne by the company: ' + money(damageClaimCost(claim)) + '.' : 'No charge.')
      + (resolution.notes ? '\n' + resolution.notes : '')),
    signature: 'Inspected and approved by',
  };
}
