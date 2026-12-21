'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { FieldError, Modal, inputClass } from '@/components/ui/Primitives';
import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion';
import { GlassCheckbox, PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { ITEM_KINDS, UNIT_LABELS, itemFields, nextItemSku, quantityStep } from '@/lib/item-master';
import { productCategories } from '@/lib/product-categories';
import { factoryDate } from '@/lib/procurement';
import { formatPKR } from '@/lib/erp-engine';
import { useErp } from '@/lib/erp-store';
import type { BaseUnit, CatalogItem, ItemKind, ItemProfile, ItemStatus } from '@/lib/erp-types';
import { Select } from '@/components/ui/Select';
import { ChevronDown } from '@/components/ui/icons';
import { cn } from '@/lib/utils';

/** One line under each category card, so people can tell them apart without knowing the codes. */
const KIND_HINTS: Record<ItemKind, string> = {
  fan: 'Fans, washing machines, heaters and other products you sell',
  motor: 'Motors, stators and other sub-assemblies',
  wire: 'Enamelled copper wire, bought by kg',
  component: 'Blades, laminations, capacitors, parts',
  consumable: 'Varnish, tape, sleeves, grease',
  packaging: 'Cartons, thermocol, tape, kits',
  scrap: 'Copper and steel scrap you recover',
};

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', wide && 'sm:col-span-2')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

function Step({ number, title, hint, children }: { number: number; title: string; hint?: string; children: ReactNode }) {
  return <section className="grid gap-3 border-t border-line pt-5 first:border-t-0 first:pt-0 sm:grid-cols-[13rem_minmax(0,1fr)] sm:gap-6">
    <div className="flex gap-2.5 sm:block">
      <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-ink sm:mb-2">{number}</span>
      <div>
        <h3 className="text-sm font-semibold text-fg">{title}</h3>
        {hint && <p className="mt-0.5 text-xs leading-5 text-fg-3">{hint}</p>}
      </div>
    </div>
    <div className="min-w-0 space-y-3">{children}</div>
  </section>;
}

const grid = 'grid gap-x-3 gap-y-3.5 sm:grid-cols-2';

export function ItemCreationForm({ onClose, onCreated }: { onClose: () => void; onCreated: (item: CatalogItem) => void }) {
  const { createItem, data, role } = useErp();
  const canOpenStock = role === 'owner_admin' || role === 'accounts_officer';
  const [kind, setKind] = useState<ItemKind>('fan');
  const [subtype, setSubtype] = useState('finished_fan');
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('pcs');
  const [categoryId, setCategoryId] = useState('');
  const [tracking, setTracking] = useState<ItemProfile['tracking']>('lot');
  const [location, setLocation] = useState(ITEM_KINDS.fan.location);
  const [compatibleFanIds, setCompatibleFanIds] = useState<string[]>([]);
  const [openingQty, setOpeningQty] = useState('');
  const [openingRate, setOpeningRate] = useState('');
  const [error, setError] = useState('');
  const details = ITEM_KINDS[kind];
  const subtypes = Object.entries(details.subtypes);
  const categories = productCategories(data).filter(entry => entry.status === 'active');
  const category = kind === 'fan' ? categories.find(entry => entry.id === categoryId) : undefined;
  const fields = itemFields(kind, subtype, category);
  const numberFields = new Set(category?.fields.filter(entry => entry.type === 'number').map(entry => entry.key));
  const nextCode = nextItemSku(data.items, kind, category);
  const units = details.subtypes[subtype].units;
  const fans = data.items.filter(item => item.role === 'finished_good' && item.status === 'active');
  const openingValue = Number(openingQty) * Number(openingRate);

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
    if (!value('name')) { setError('Enter the item name.'); return; }
    if (kind === 'fan' && !category) { setError('Choose the product category.'); return; }
    const missing = fields.find(field => field.required && !value(field.key));
    if (missing) { setError('Enter ' + missing.label.toLowerCase() + '.'); return; }
    if (!location.trim()) { setError('Enter the default stock location under Stock and purchasing settings.'); return; }
    const pack = value('pack') || value('packQuantity')
      ? { name: value('pack'), quantity: Number(value('packQuantity')) } : undefined;
    const quantity = Number(openingQty || 0);
    const rate = Number(openingRate || 0);
    if (!Number.isFinite(quantity) || quantity < 0) { setError('Enter the opening stock as zero or more.'); return; }
    if (quantity > 0 && !(Number.isFinite(rate) && rate > 0)) { setError('Enter the unit cost of the opening stock.'); return; }
    const result = createItem({
      name: value('name'), baseUnit, status: value('status') as ItemStatus,
      reorderLevel: Number(value('reorder') || 0), specNote: value('note'),
      profile: {
        kind, subtype, categoryId: category?.id, location: location.trim(), tracking,
        specs: Object.fromEntries(fields.map(field => [field.key, value(field.key)])),
        compatibleFanIds: kind === 'motor' ? compatibleFanIds : undefined, purchasePack: pack,
        supplierReference: value('supplier'), barcode: value('barcode'),
      },
    }, quantity > 0 ? { quantity, rate, date: value('openingDate') || factoryDate() } : undefined);
    if ('error' in result) setError(result.error);
    else onCreated(result);
  }

  return <Modal open expandable onClose={onClose} title="Add item" maxWidth="max-w-4xl"
    subtitle={'Code ' + nextCode + ' is assigned when you save.'}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
      <PrimaryButton type="submit" form="new-catalog-item">Save item</PrimaryButton>
    </div>}>
    <form id="new-catalog-item" onSubmit={submit} noValidate className="space-y-5">
      {error && <FieldError message={error} />}

      <Step number={1} title="What are you adding?" hint="The category sets the code, units and the details asked below.">
        <div role="radiogroup" aria-label="Item category" className="grid grid-cols-2 gap-2 lg:grid-cols-3">
          {(Object.keys(ITEM_KINDS) as ItemKind[]).map(id => {
            const selected = id === kind;
            return <button key={id} type="button" role="radio" aria-checked={selected} onClick={() => selectKind(id)}
              className={cn('flex min-h-16 min-w-0 flex-col items-start gap-0.5 rounded-lg border px-2.5 py-2 sm:px-3 sm:py-2.5 text-left transition-[border-color,background-color,box-shadow]',
                selected ? 'border-accent bg-accent-soft/50 shadow-[0_0_0_1px_var(--accent)]' : 'border-line bg-surface hover:border-line-strong hover:bg-surface-2')}>
              <span className="flex w-full items-center justify-between gap-2 text-[13px] font-semibold text-fg">
                {ITEM_KINDS[id].label}
                <span className="font-mono text-[10.5px] font-medium text-fg-3">{ITEM_KINDS[id].prefix}</span>
              </span>
              <span className="text-[11.5px] leading-4 text-fg-3">{KIND_HINTS[id]}</span>
            </button>;
          })}
        </div>
        {subtypes.length > 1 && <Field label="Type">
          <Select value={subtype} onChange={next => {
            setSubtype(next);
            setBaseUnit(details.subtypes[next].units[0]);
            setError('');
          }} options={subtypes.map(([id, option]) => ({ value: id, label: option.label }))} />
        </Field>}
      </Step>

      <Step number={2} title="Basic details" hint="How the item appears on orders, invoices and stock reports.">
        <div className={grid}>
          <Field label="Item name *" wide><input className={inputClass} name="name" maxLength={120} placeholder={kind === 'fan' ? 'For example, ' + (category?.name ? category.name + ' — model name' : 'Eco Breeze 56" ceiling fan') : undefined} /></Field>
          <Field label="Item code" hint="Assigned automatically. Codes never change.">
            <p className="flex min-h-9 items-center rounded-lg bg-surface-2 px-2.5 font-mono text-[13px] font-semibold text-accent-ink">{nextCode}</p>
          </Field>
          <Field label="Stock unit" hint="Quantities are counted in this unit.">
            <Select value={baseUnit} onChange={next => setBaseUnit(next as BaseUnit)} disabled={units.length < 2}
              options={units.map(unit => ({ value: unit, label: UNIT_LABELS[unit] + ' (' + unit + ')' }))} />
          </Field>
          {kind === 'fan' && <Field label="Product category *" hint="Set up categories and their fields in Master data → Product categories.">
            <Select value={categoryId} aria-label="Product category" placeholder="Choose a category" onChange={next => {
              const picked = categories.find(entry => entry.id === next);
              setCategoryId(next);
              if (picked) { setBaseUnit(picked.unit); setLocation(picked.location); }
              setError('');
            }} options={categories.map(entry => ({ value: entry.id, label: entry.name }))} /></Field>}
          <Field label="Status"><Select name="status" defaultValue="active"
            options={[{ value: 'active', label: 'Active' }, { value: 'draft', label: 'Draft' }, { value: 'inactive', label: 'Inactive' }]} /></Field>
        </div>
      </Step>

      {(fields.length > 0 || kind === 'motor') && <Step number={3} title="Specifications" hint="Fields marked * are required for this type.">
        <div key={kind + subtype + categoryId} className={grid}>
          {fields.map(field => <Field key={field.key} label={field.label + (field.required ? ' *' : '')}>
            {field.choices ? <Select name={field.key} placeholder="Choose…" options={field.choices.map(value => ({ value, label: value }))} />
              : <input name={field.key} className={inputClass} type={numberFields.has(field.key) ? 'number' : 'text'} step="any" />}
          </Field>)}
        </div>
        {kind === 'motor' && fans.length > 0 && <fieldset className="rounded-lg border border-line px-3 pb-2.5">
          <legend className="px-1 text-sm font-medium">Fits these products (optional)</legend>
          <div className="grid max-h-32 gap-1.5 overflow-y-auto text-sm sm:grid-cols-2">
            {fans.map(item => <label key={item.id} className="flex min-w-0 items-center gap-2">
              <GlassCheckbox checked={compatibleFanIds.includes(item.id)}
                onChange={checked => setCompatibleFanIds(previous => checked ? [...previous, item.id] : previous.filter(id => id !== item.id))} />
              <span className="truncate">{item.name}</span>
            </label>)}
          </div>
        </fieldset>}
      </Step>}

      {canOpenStock && <Step number={fields.length > 0 || kind === 'motor' ? 4 : 3} title="Opening stock" hint="Only if you already have this item in stock. Leave blank otherwise.">
        <div className="grid gap-x-3 gap-y-3.5 sm:grid-cols-3">
          <Field label={`Quantity (${baseUnit})`}><input className={inputClass} name="openingQuantity" type="number" min="0" step={quantityStep(baseUnit)} placeholder="0"
            value={openingQty} onChange={event => setOpeningQty(event.target.value)} /></Field>
          <Field label={`Unit cost (PKR / ${baseUnit})`}><input className={inputClass} name="openingRate" type="number" min="0" step="0.01" placeholder="0.00"
            value={openingRate} onChange={event => setOpeningRate(event.target.value)} /></Field>
          <Field label="As of"><DateField className={inputClass} name="openingDate" defaultValue={factoryDate()} max={factoryDate()} /></Field>
        </div>
        <p className="text-xs text-fg-3">
          {openingValue > 0 ? <>Stock value <strong className="font-semibold text-fg">{formatPKR(openingValue)}</strong> goes into {location || 'the default location'} and is posted to inventory against Opening Inventory Balance.</>
            : 'The stock is added at this cost and posted to inventory against Opening Inventory Balance.'}
        </p>
      </Step>}

      <GlassAccordion variant="tiles" tint={1} bounce={false} className="w-full">
        <GlassAccordionItem value="stock-settings">
        <GlassAccordionTrigger><span>Stock and purchasing settings <span className="font-normal opacity-70">· optional</span></span></GlassAccordionTrigger>
        {/* Kept in the form while closed, so its defaults are saved. */}
        <GlassAccordionContent keepMounted>
        <div className="space-y-3.5">
          <div className={grid}>
            <Field label="Default stock location"><input className={inputClass} value={location} onChange={event => setLocation(event.target.value)} /></Field>
            <Field label={`Reorder level (${baseUnit})`} hint="Shows a low-stock alert at or below this."><input className={inputClass} name="reorder" type="number" min="0" step={quantityStep(baseUnit)} defaultValue="0" /></Field>
            <Field label="Tracking"><Select value={tracking} disabled={kind === 'wire'} onChange={next => setTracking(next as ItemProfile['tracking'])}
              options={[{ value: 'none', label: 'No tracking' }, { value: 'lot', label: 'By lot' }, { value: 'serial', label: 'By serial number' }, { value: 'spool', label: 'By spool' }]} /></Field>
            <Field label="Barcode"><input className={inputClass} name="barcode" /></Field>
            {kind !== 'wire' && <>
              <Field label="Purchase pack" hint="For example, box or carton"><input className={inputClass} name="pack" /></Field>
              <Field label={`${baseUnit} per pack`}><input className={inputClass} name="packQuantity" type="number" min={quantityStep(baseUnit)} step={quantityStep(baseUnit)} /></Field>
            </>}
            <Field label="Supplier part reference" wide><input className={inputClass} name="supplier" /></Field>
          </div>
          {kind === 'wire' && <p className="text-xs text-fg-3">Wire is received by measured net kg. Spool count is kept separately from stock weight.</p>}
          <Field label="Notes"><textarea className={inputClass} name="note" rows={2} /></Field>
        </div>
        </GlassAccordionContent>
        </GlassAccordionItem>
      </GlassAccordion>
    </form>
  </Modal>;
}
