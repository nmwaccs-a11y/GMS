'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { EntrySection, FieldError, Modal, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { FAN_FAMILIES, ITEM_KINDS, UNIT_LABELS, itemFields, quantityStep } from '@/lib/item-master';
import { useErp } from '@/lib/erp-store';
import type { BaseUnit, CatalogItem, FanFamily, ItemKind, ItemProfile, ItemStatus } from '@/lib/erp-types';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm font-medium"><span className="block">{label}</span>{children}</label>;
}

export function ItemCreationForm({ onClose, onCreated }: { onClose: () => void; onCreated: (item: CatalogItem) => void }) {
  const { createItem, data } = useErp();
  const [kind, setKind] = useState<ItemKind>('fan');
  const [subtype, setSubtype] = useState('finished_fan');
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('pcs');
  const [family, setFamily] = useState<FanFamily | ''>('');
  const [tracking, setTracking] = useState<ItemProfile['tracking']>('lot');
  const [location, setLocation] = useState(ITEM_KINDS.fan.location);
  const [compatibleFanIds, setCompatibleFanIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const details = ITEM_KINDS[kind];
  const fields = itemFields(kind, subtype);
  const units = details.subtypes[subtype].units;

  function selectKind(value: ItemKind) {
    const config = ITEM_KINDS[value];
    const [first, option] = Object.entries(config.subtypes)[0];
    setKind(value);
    setSubtype(first);
    setBaseUnit(option.units[0]);
    setLocation(config.location);
    setTracking(config.tracking);
    setError('');
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const pack = value('pack') || value('packQuantity')
      ? { name: value('pack'), quantity: Number(value('packQuantity')) } : undefined;
    const result = createItem({
      name: value('name'), baseUnit, status: value('status') as ItemStatus,
      reorderLevel: Number(value('reorder')), specNote: value('note'),
      profile: {
        kind, subtype, fanFamily: kind === 'fan' && family ? family : undefined, location, tracking,
        specs: Object.fromEntries(fields.map(field => [field.key, value(field.key)])),
        compatibleFanIds: kind === 'motor' ? compatibleFanIds : undefined, purchasePack: pack,
        supplierReference: value('supplier'), barcode: value('barcode'),
      },
    });
    if ('error' in result) setError(result.error);
    else onCreated(result);
  }

  return <Modal open expandable onClose={onClose} title="Create inventory item" maxWidth="max-w-4xl"
    subtitle="Choose what you stock to see its units and specification fields."
    footer={<div className="flex justify-end gap-2">
      <button type="button" onClick={onClose} className={secondaryBtnClass}>Cancel</button>
      <button type="submit" form="new-catalog-item" className={primaryBtnClass}>Create item</button>
    </div>}>
    <form id="new-catalog-item" onSubmit={submit} className="grid items-start gap-4 lg:grid-cols-2">
      {error && <div className="lg:col-span-2"><FieldError message={error} /></div>}
      <div className="min-w-0 space-y-4">
        <EntrySection title="Item identity">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Item category"><select className={inputClass} value={kind} onChange={event => selectKind(event.target.value as ItemKind)}>
              {Object.entries(ITEM_KINDS).map(([id, config]) => <option key={id} value={id}>{config.label}</option>)}
            </select></Field>
            <Field label="Item type"><select className={inputClass} value={subtype} onChange={event => {
              setSubtype(event.target.value);
              setBaseUnit(details.subtypes[event.target.value].units[0]);
              setError('');
            }}>
              {Object.entries(details.subtypes).map(([id, option]) => <option key={id} value={id}>{option.label}</option>)}
            </select></Field>
            <Field label="Item name"><input className={inputClass} name="name" required /></Field>
            <div className="text-sm font-medium"><span className="block">Item code</span><p className="mt-1 rounded-lg bg-[var(--erp-navigation)] px-3 py-2.5 text-[var(--erp-chart-caption)]">
              <span className="font-mono font-semibold text-[var(--accent-ink)]">{details.prefix}</span> · Assigned on save
            </p></div>
          </div>
        </EntrySection>
        <EntrySection title="Specifications">
          <div key={kind + subtype} className="grid gap-3 sm:grid-cols-2">
            {kind === 'fan' && <Field label="Fan family"><select className={inputClass} required value={family} onChange={event => setFamily(event.target.value as FanFamily)}>
              <option value="">Choose a family</option>
              {Object.entries(FAN_FAMILIES).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select></Field>}
            {fields.map(field => <Field key={field.key} label={field.label}>
              {field.choices ? <select name={field.key} required={field.required} className={inputClass}>
                <option value="">Choose…</option>{field.choices.map(value => <option key={value}>{value}</option>)}
              </select> : <input name={field.key} required={field.required} className={inputClass} />}
            </Field>)}
          </div>
          {kind === 'motor' && data.items.some(item => item.role === 'finished_good' && item.status === 'active') &&
            <fieldset className="rounded-lg border border-[var(--erp-card-border)] px-3 pb-2">
              <legend className="px-1 text-sm font-medium">Compatible fans (optional)</legend>
              <div className="grid max-h-28 gap-1 overflow-y-auto text-sm sm:grid-cols-2">
                {data.items.filter(item => item.role === 'finished_good' && item.status === 'active').map(item =>
                  <label key={item.id} className="flex items-center gap-2"><input type="checkbox" checked={compatibleFanIds.includes(item.id)}
                    onChange={event => setCompatibleFanIds(previous => event.target.checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} />
                    {item.name}</label>)}
              </div>
            </fieldset>}
        </EntrySection>
      </div>
      <EntrySection title="Stock settings">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Base inventory unit"><select className={inputClass} value={baseUnit} onChange={event => setBaseUnit(event.target.value as BaseUnit)}>
            {units.map(unit => <option key={unit} value={unit}>{UNIT_LABELS[unit]} ({unit})</option>)}
          </select></Field>
          <Field label={`Reorder level (${baseUnit})`}><input className={inputClass} name="reorder" type="number" min="0" step={quantityStep(baseUnit)} defaultValue="0" /></Field>
          <Field label="Default stock location"><input className={inputClass} value={location} required onChange={event => setLocation(event.target.value)} /></Field>
          <Field label="Tracking"><select className={inputClass} value={tracking} disabled={kind === 'wire'} onChange={event => setTracking(event.target.value as ItemProfile['tracking'])}>
            <option value="none">No tracking preference</option><option value="lot">Lot</option><option value="serial">Serial</option><option value="spool">Spool</option>
          </select></Field>
          {kind !== 'wire' && <>
            <Field label="Purchase pack name (optional)"><input className={inputClass} name="pack" placeholder="For example, box" /></Field>
            <Field label={`Fixed ${baseUnit} per pack`}><input className={inputClass} name="packQuantity" type="number" min={quantityStep(baseUnit)} step={quantityStep(baseUnit)} /></Field>
          </>}
          <Field label="Supplier part reference"><input className={inputClass} name="supplier" /></Field>
          <Field label="Barcode"><input className={inputClass} name="barcode" /></Field>
          <Field label="Status"><select className={inputClass} name="status"><option value="active">Active</option><option value="draft">Draft</option><option value="inactive">Inactive</option></select></Field>
        </div>
        {kind === 'wire' && <p className="text-xs text-[var(--erp-chart-caption)]">Receive by measured net kg. Spool count is separate from stock weight.</p>}
        <Field label="Notes"><textarea className={inputClass} name="note" rows={2} /></Field>
      </EntrySection>
    </form>
  </Modal>;
}
