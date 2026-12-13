'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { EntrySection, FieldError, Modal, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { FAN_FAMILIES, ITEM_KINDS, UNIT_LABELS, itemFields, nextItemSku, quantityStep } from '@/lib/item-master';
import { factoryDate } from '@/lib/procurement';
import { useErp } from '@/lib/erp-store';
import type { BaseUnit, CatalogItem, FanFamily, ItemKind, ItemProfile, ItemStatus } from '@/lib/erp-types';
import { Select } from '@/components/ui/Select';

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block space-y-1 text-sm font-medium"><span className="block">{label}</span>{children}</label>;
}

export function ItemCreationForm({ onClose, onCreated }: { onClose: () => void; onCreated: (item: CatalogItem) => void }) {
  const { createItem, data, role } = useErp();
  const canOpenStock = role === 'owner_admin' || role === 'accounts_officer';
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
    const openingQuantity = Number(value('openingQuantity') || 0);
    const openingRate = Number(value('openingRate') || 0);
    if (!Number.isFinite(openingQuantity) || openingQuantity < 0) { setError('Enter the opening stock as zero or more.'); return; }
    if (openingQuantity > 0 && !(Number.isFinite(openingRate) && openingRate > 0)) { setError('Enter the unit cost of the opening stock.'); return; }
    const result = createItem({
      name: value('name'), baseUnit, status: value('status') as ItemStatus,
      reorderLevel: Number(value('reorder')), specNote: value('note'),
      profile: {
        kind, subtype, fanFamily: kind === 'fan' && family ? family : undefined, location, tracking,
        specs: Object.fromEntries(fields.map(field => [field.key, value(field.key)])),
        compatibleFanIds: kind === 'motor' ? compatibleFanIds : undefined, purchasePack: pack,
        supplierReference: value('supplier'), barcode: value('barcode'),
      },
    }, openingQuantity > 0 ? { quantity: openingQuantity, rate: openingRate, date: value('openingDate') || factoryDate() } : undefined);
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
            <Field label="Item category"><Select value={kind} onChange={next => selectKind(next as ItemKind)}
              options={Object.entries(ITEM_KINDS).map(([id, config]) => ({ value: id, label: config.label }))} /></Field>
            <Field label="Item type"><Select value={subtype} onChange={next => {
              setSubtype(next);
              setBaseUnit(details.subtypes[next].units[0]);
              setError('');
            }} options={Object.entries(details.subtypes).map(([id, option]) => ({ value: id, label: option.label }))} /></Field>
            <Field label="Item name"><input className={inputClass} name="name" required /></Field>
            <div className="text-sm font-medium"><span className="block">Item code</span><p className="mt-1 rounded-lg bg-[var(--erp-navigation)] px-3 py-2.5 text-[var(--erp-chart-caption)]">
              <span className="font-mono font-semibold text-[var(--accent-ink)]">{nextItemSku(data.items, kind)}</span> · Assigned on save
            </p></div>
          </div>
        </EntrySection>
        <EntrySection title="Specifications">
          <div key={kind + subtype} className="grid gap-3 sm:grid-cols-2">
            {kind === 'fan' && <Field label="Fan family"><Select name="fanFamilyChoice" required value={family} onChange={next => setFamily(next as FanFamily)} placeholder="Choose a family"
              options={Object.entries(FAN_FAMILIES).map(([id, label]) => ({ value: id, label }))} /></Field>}
            {fields.map(field => <Field key={field.key} label={field.label}>
              {field.choices ? <Select name={field.key} required={field.required} placeholder="Choose…"
                options={field.choices.map(value => ({ value, label: value }))} /> : <input name={field.key} required={field.required} className={inputClass} />}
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
          <Field label="Base inventory unit"><Select value={baseUnit} onChange={next => setBaseUnit(next as BaseUnit)}
            options={units.map(unit => ({ value: unit, label: UNIT_LABELS[unit] + ' (' + unit + ')' }))} /></Field>
          <Field label={`Reorder level (${baseUnit})`}><input className={inputClass} name="reorder" type="number" min="0" step={quantityStep(baseUnit)} defaultValue="0" /></Field>
          <Field label="Default stock location"><input className={inputClass} value={location} required onChange={event => setLocation(event.target.value)} /></Field>
          <Field label="Tracking"><Select value={tracking} disabled={kind === 'wire'} onChange={next => setTracking(next as ItemProfile['tracking'])}
            options={[{ value: 'none', label: 'No tracking preference' }, { value: 'lot', label: 'Lot' }, { value: 'serial', label: 'Serial' }, { value: 'spool', label: 'Spool' }]} /></Field>
          {kind !== 'wire' && <>
            <Field label="Purchase pack name (optional)"><input className={inputClass} name="pack" placeholder="For example, box" /></Field>
            <Field label={`Fixed ${baseUnit} per pack`}><input className={inputClass} name="packQuantity" type="number" min={quantityStep(baseUnit)} step={quantityStep(baseUnit)} /></Field>
          </>}
          <Field label="Supplier part reference"><input className={inputClass} name="supplier" /></Field>
          <Field label="Barcode"><input className={inputClass} name="barcode" /></Field>
          <Field label="Status"><Select name="status" defaultValue="active" options={[{ value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'inactive', label: 'Inactive' }]} /></Field>
        </div>
        {kind === 'wire' && <p className="text-xs text-[var(--erp-chart-caption)]">Receive by measured net kg. Spool count is separate from stock weight.</p>}
        <Field label="Notes"><textarea className={inputClass} name="note" rows={2} /></Field>
      </EntrySection>
      {canOpenStock && <EntrySection title="Opening stock (optional)" className="lg:col-span-2">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={`Quantity already in stock (${baseUnit})`}><input className={inputClass} name="openingQuantity" type="number" min="0" step={quantityStep(baseUnit)} placeholder="0" /></Field>
          <Field label={`Unit cost (PKR per ${baseUnit})`}><input className={inputClass} name="openingRate" type="number" min="0" step="0.01" placeholder="0.00" /></Field>
          <Field label="Stock as of"><input className={inputClass} name="openingDate" type="date" defaultValue={factoryDate()} max={factoryDate()} /></Field>
        </div>
        <p className="text-xs text-[var(--erp-chart-caption)]">Adds the stock to {location || 'the default location'} at this cost and posts it to inventory against Opening Inventory Balance. Leave blank for a new item with no stock.</p>
      </EntrySection>}
    </form>
  </Modal>;
}
