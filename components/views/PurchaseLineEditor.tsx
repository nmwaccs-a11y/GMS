'use client';

import { Pencil } from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import { IconAction } from '@/components/ui/IconAction';
import { purchaseReceiptLinePermissions, type ReceiptLineChange } from '@/lib/entry-edits';
import type { GoodsReceipt, PurchaseInvoice } from '@/lib/erp-types';
import { DocumentLineEditor } from './DocumentLineEditor';

export function receiptLine(receipt: GoodsReceipt): ReceiptLineChange {
  return { receiptId: receipt.id, quantity: receipt.receivedQty, rate: receipt.unitPrice, costs: receipt.landedCost,
    gross: receipt.grossWeightKg, tare: receipt.tareWeightKg };
}

export function receiptLineChanged(receipt: GoodsReceipt, line: ReceiptLineChange) {
  const before = receiptLine(receipt);
  return line.quantity !== before.quantity || line.rate !== before.rate || line.costs !== before.costs ||
    line.gross !== before.gross || line.tare !== before.tare;
}

export function PurchaseLinePencil({ label, onClick }: { label: string; onClick: () => void }) {
  return <IconAction icon={Pencil} label={label} hint="Edit line" onClick={onClick}
    className="text-indigo-700 hover:text-indigo-900 dark:text-indigo-300"
    iconClassName="motion-safe:transition-transform motion-safe:duration-150 motion-safe:group-hover:scale-110" />;
}

export function PurchaseReceiptLineEditor({ receipt, invoice, initial, onSave, onClose }: {
  receipt: GoodsReceipt;
  invoice?: PurchaseInvoice;
  initial: ReceiptLineChange;
  onSave: (line: ReceiptLineChange) => void;
  onClose: () => void;
}) {
  const { data, role } = useErp();
  const item = data.items.find(row => row.id === receipt.itemId);
  const permissions = purchaseReceiptLinePermissions(data, receipt, role, invoice);
  return <DocumentLineEditor title={invoice ? 'Edit supplier invoice line' : 'Edit receipt line'}
    reference={[invoice?.invoiceNumber, receipt.grnNumber, receipt.poNumber].filter(Boolean).join(' · ')}
    itemLabel="Material" unit={item?.baseUnit ?? 'unit'} models={[{ value: receipt.itemId, label: item?.name ?? receipt.itemId }]}
    initial={{ itemId: receipt.itemId, quantity: String(initial.quantity), rate: String(initial.rate), costs: String(initial.costs),
      gross: initial.gross === undefined ? undefined : String(initial.gross), tare: initial.tare === undefined ? undefined : String(initial.tare) }}
    quantityEditable={permissions.quantity} rateEditable={permissions.rate}
    limitation={!permissions.quantity ? 'The amounts on this line are locked by linked documents, later stock activity, or incomplete posting history.'
      : !permissions.rate ? 'The material and unit price come from the linked purchase order.' : undefined}
    onSave={values => onSave({ receiptId: receipt.id, quantity: Number(values.quantity), rate: Number(values.rate), costs: Number(values.costs),
      gross: values.gross === undefined ? undefined : Number(values.gross), tare: values.tare === undefined ? undefined : Number(values.tare) })}
    onClose={onClose} />;
}
