'use client';

import { useId, useState, type FormEvent } from 'react';
import { Modal } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { procurementInputClass as inputClass } from './ProcurementControls';
import { purchaseMoney as money } from '@/lib/print-purchase';
import { quantityStep, roundQuantity, validQuantity } from '@/lib/item-master';
import type { BaseUnit } from '@/lib/erp-types';
import { salesAmount } from '@/lib/sales';

export type DocumentLineValues = { itemId: string; quantity: string; rate: string; reason?: string; gross?: string; tare?: string; costs?: string;
  /** Set for a product typed on the invoice: its name and unit are edited as text. */
  description?: string; unit?: string;
  /** Model or specification printed under the product. Shown when set. */
  specification?: string };

export function DocumentLineEditor({ title, reference, initial, models, modelEditable, quantityEditable, textEditable = quantityEditable, rateEditable, costsEditable = quantityEditable, limitation, getAmount, itemLabel = 'Product', unit = 'units', rateLabel, amountLabel, quantityError, onClose, onSave }: {
  title: string;
  reference?: string;
  initial: DocumentLineValues;
  models: { value: string; label: string; detail?: string }[];
  modelEditable?: boolean;
  quantityEditable: boolean;
  /** Whether the specification and a typed product's unit can change. Defaults to the quantity's setting. */
  textEditable?: boolean;
  rateEditable: boolean;
  costsEditable?: boolean;
  limitation?: string;
  itemLabel?: string;
  unit?: string | ((itemId: string) => string);
  rateLabel?: string;
  amountLabel?: string;
  getAmount?: (values: DocumentLineValues) => number;
  /** A message shown on the quantity field, such as more units than the sales order has left; saving waits until it clears. */
  quantityError?: (values: DocumentLineValues) => string | undefined;
  onClose: () => void;
  onSave: (values: DocumentLineValues) => void;
}) {
  const id = useId();
  const [values, setValues] = useState(initial);
  const canEdit = modelEditable || quantityEditable || rateEditable || values.reason !== undefined;
  const typedProduct = values.description !== undefined;
  const quantityUnit = typeof unit === 'string' ? unit : unit(values.itemId);
  const weighed = values.gross !== undefined && values.tare !== undefined;
  const baseUnit = quantityUnit as BaseUnit;
  const quantity = weighed ? roundQuantity(Number(values.gross) - Number(values.tare), 'kg') : Number(values.quantity);
  const validQty = quantity > 0 && validQuantity(quantity, baseUnit);
  const rate = Number(values.rate);
  const overQuantity = quantityEditable ? quantityError?.({ ...values, quantity: String(quantity) }) : undefined;
  const valid = (typedProduct ? !!values.description?.trim() && !!values.unit?.trim() : !!values.itemId) && Number.isFinite(quantity) && validQty &&
    Number.isFinite(rate) && rate >= 0 && (!rateEditable || (rate > 0 && salesAmount(rate) === rate)) &&
    (values.reason === undefined || !!values.reason.trim()) && !overQuantity;
  const amount = getAmount ? getAmount({ ...values, quantity: String(quantity) }) : salesAmount(quantity * rate + Number(values.costs ?? 0));
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (valid && canEdit) onSave({ ...values, quantity: String(quantity) });
  }

  return <Modal open compact title={title} subtitle={reference} onClose={onClose} footer={<div className="flex justify-end gap-2">
    <SecondaryButton type="button" onClick={onClose}>{canEdit ? 'Cancel' : 'Done'}</SecondaryButton>
    {canEdit && <PrimaryButton type="submit" form={id} disabled={!valid}>Save line</PrimaryButton>}
  </div>}>
    <form id={id} onSubmit={submit} className="space-y-4 text-sm">
      <div className="space-y-1">
        <label htmlFor={id + '-model'} className="block font-medium">{itemLabel}</label>
        {typedProduct ? <input id={id + '-model'} className={inputClass} maxLength={120} readOnly={!modelEditable} value={values.description}
          onChange={event => setValues(current => ({ ...current, description: event.target.value }))} /> : modelEditable ? <SearchableDropdown id={id + '-model'} aria-label={itemLabel} value={values.itemId} options={models}
          onChange={itemId => setValues(current => ({ ...current, itemId }))} /> :
          <input id={id + '-model'} className={inputClass} readOnly value={models.find(option => option.value === values.itemId)?.label ?? values.itemId} />}
      </div>
      {values.specification !== undefined && <label className="block space-y-1 font-medium">Model or specification
        <input className={inputClass} maxLength={200} readOnly={!textEditable} placeholder="Optional" value={values.specification}
          onChange={event => setValues(current => ({ ...current, specification: event.target.value }))} />
      </label>}
      <div className={'grid gap-3 ' + (typedProduct ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
        <label className="block space-y-1 font-medium">{typedProduct ? 'Quantity' : 'Quantity (' + quantityUnit + ')'}
          <input className={inputClass} type="number" min={quantityStep(baseUnit)} step={quantityStep(baseUnit)} required readOnly={!quantityEditable || weighed}
            aria-invalid={overQuantity ? true : undefined} aria-describedby={overQuantity ? id + '-qty-error' : undefined}
            value={weighed ? String(quantity) : values.quantity} onChange={event => setValues(current => ({ ...current, quantity: event.target.value }))} />
          {overQuantity && <span id={id + '-qty-error'} className="block text-xs font-normal text-[var(--erp-danger)]">{overQuantity}</span>}
        </label>
        {typedProduct && <label className="block space-y-1 font-medium">Unit
          <input className={inputClass} maxLength={20} readOnly={!textEditable} value={values.unit}
            onChange={event => setValues(current => ({ ...current, unit: event.target.value }))} />
        </label>}
        <label className="block space-y-1 font-medium">{rateLabel ?? (values.reason !== undefined ? 'Credit rate per unit' : 'Unit price (PKR)')}
          <input className={inputClass} type="number" min="0" step="0.01" required readOnly={!rateEditable}
            value={values.rate} onChange={event => setValues(current => ({ ...current, rate: event.target.value }))} />
        </label>
      </div>
      {weighed && <div className="grid gap-3 sm:grid-cols-2">
        <label className="block space-y-1 font-medium">Gross weight (kg)
          <input className={inputClass} type="number" min="0.001" step="0.001" required readOnly={!quantityEditable} value={values.gross}
            onChange={event => setValues(current => ({ ...current, gross: event.target.value }))} />
        </label>
        <label className="block space-y-1 font-medium">Empty container (kg)
          <input className={inputClass} type="number" min="0" step="0.001" required readOnly={!quantityEditable} value={values.tare}
            onChange={event => setValues(current => ({ ...current, tare: event.target.value }))} />
        </label>
      </div>}
      {values.costs !== undefined && <label className="block space-y-1 font-medium">Receiving costs (PKR)
        <input className={inputClass} type="number" min="0" step="0.01" required readOnly={!costsEditable} value={values.costs}
          onChange={event => setValues(current => ({ ...current, costs: event.target.value }))} />
      </label>}
      {values.reason !== undefined && <label className="block space-y-1 font-medium">Reason for return
        <textarea className={inputClass} rows={2} required value={values.reason}
          onChange={event => setValues(current => ({ ...current, reason: event.target.value }))} />
      </label>}
      {limitation && <p className="text-sm text-[var(--erp-chart-caption)]">{limitation}</p>}
      <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--erp-card-border)] bg-[var(--erp-workspace)] px-3 py-2" aria-live="polite">
        <span>{amountLabel ?? (values.reason !== undefined ? 'Line credit' : 'Line amount')}</span>
        <strong className="tabular-nums">{money(Number.isFinite(amount) ? Math.max(0, amount) : 0)}</strong>
      </div>
    </form>
  </Modal>;
}
