'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Modal, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton, dangerIconButtonClass } from '@/components/ui/Glass';
import { Loader, Sparkles, Trash2 } from '@/components/ui/icons';
import { Select } from '@/components/ui/Select';
import { UNIT_LABELS, itemFields, itemKind, quantityStep } from '@/lib/item-master';
import { MAX_DESCRIPTION, assistantCatalog } from '@/lib/item-assistant';
import { PART_TYPES, cleanItemPlan, isSubAssembly, partType, removePart, retypePart, type ItemPlan, type PlanPart } from '@/lib/item-plan';
import { productCategories } from '@/lib/product-categories';
import { callStaffApi } from '@/lib/supabase-browser';
import { useErp } from '@/lib/erp-store';
import type { BaseUnit, CatalogItem } from '@/lib/erp-types';
import { cn } from '@/lib/utils';

const EXAMPLE = 'Madhani, AC 220v, copper motor, stainless steel rod 18 inch, plastic phool, wooden stand, on/off switch, packed in a carton';
const typeOptions = PART_TYPES.map(type => ({ value: type.id, label: type.label }));

function Field({ label, missing, children, className }: { label: string; missing?: boolean; children: ReactNode; className?: string }) {
  return <label className={cn('block min-w-0 space-y-1 text-xs font-medium text-fg-2', className)}>
    <span className="block">{label}{missing && <span className="text-danger"> · needed</span>}</span>
    {children}
  </label>;
}

/** Describe a product, check the drafted parts and recipe, then save them all together. */
export function ItemAssistant({ onClose, onSaved }: { onClose: () => void; onSaved: (product: CatalogItem) => void }) {
  const { data, saveItemPlan } = useErp();
  const [available, setAvailable] = useState<boolean | null>(null);
  const [description, setDescription] = useState('');
  const [plan, setPlan] = useState<ItemPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let open = true;
    fetch('/api/item-assistant', { cache: 'no-store' }).then(response => response.json())
      .then(body => { if (open) setAvailable(Boolean(body.available)); })
      .catch(() => { if (open) setAvailable(true); }); // Asking will say what is wrong.
    return () => { open = false; };
  }, []);

  async function ask() {
    if (!description.trim()) { setError('Describe the product first.'); return; }
    setBusy(true);
    setError('');
    try {
      const { draft } = await callStaffApi<{ draft: unknown }>('/api/item-assistant', {
        method: 'POST', body: { description, catalog: assistantCatalog(data.items, productCategories(data)) },
      });
      setPlan(cleanItemPlan(draft, data));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The assistant is not available right now.');
    } finally {
      setBusy(false);
    }
  }

  function save() {
    if (!plan) return;
    const result = saveItemPlan(plan);
    if ('error' in result) setError(result.error);
    else onSaved(result.product);
  }

  const change = (next: ItemPlan) => { setPlan(next); setError(''); };
  const changePart = (part: PlanPart) => plan && change({ ...plan, parts: plan.parts.map(row => row.key === part.key ? part : row) });
  const newItems = plan ? plan.parts.filter(part => !part.itemId).length + (plan.product.itemId ? 0 : 1) : 0;

  return <Modal open expandable onClose={onClose} title="Add with AI" maxWidth="max-w-4xl"
    subtitle={plan ? 'Check every line. Nothing is saved until you press Save.' : 'Describe a product. The AI drafts its parts and recipe for you to check.'}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto min-w-0 text-sm text-danger">{error}</p>}
      {plan ? <SecondaryButton type="button" onClick={() => { setPlan(null); setError(''); }}>Back</SecondaryButton>
        : <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>}
      {plan ? <PrimaryButton type="button" onClick={save}>{newItems ? 'Save ' + newItems + (newItems === 1 ? ' new item' : ' new items') + ' and recipe' : 'Save recipe'}</PrimaryButton>
        : <PrimaryButton type="button" disabled={busy || available === false} onClick={ask}>
          {busy ? <Loader className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          <span>{busy ? 'Drafting…' : 'Draft items'}</span>
        </PrimaryButton>}
    </div>}>
    {!plan ? <div className="space-y-3">
      {available === false && <div role="status" className="rounded-lg border border-line bg-surface-2 p-3 text-[13px] leading-5">
        <p className="font-semibold">The AI is not set up yet</p>
        <p className="text-fg-3">Create a key at aistudio.google.com/apikey, add it in Vercel under Settings → Environment Variables as GEMINI_API_KEY, then redeploy.</p>
      </div>}
      <label className="block space-y-1 text-sm font-medium">
        <span className="block">Product and its details</span>
        <textarea className={inputClass} rows={5} maxLength={MAX_DESCRIPTION} value={description} disabled={busy} placeholder={'For example: ' + EXAMPLE}
          onChange={event => { setDescription(event.target.value); setError(''); }} />
      </label>
      <p className="text-xs leading-5 text-fg-3">
        Give the sizes, voltage, wire gauge and weights you know. The AI estimates the rest. What you type goes to Google Gemini with your item names and codes and your product categories. Prices, stock, customers and suppliers are not sent.
      </p>
      {busy && <p role="status" className="text-[13px] text-fg-3">Drafting the parts and recipe. This can take up to a minute.</p>}
    </div> : <div className="space-y-5">
      <div className="rounded-lg border border-line bg-surface-2 p-3 text-[13px] leading-5">
        <p className="font-semibold">Quantities are the AI’s estimates unless you gave them</p>
        {plan.notes.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-4 text-fg-2">{plan.notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
      </div>
      <ProductFields plan={plan} onChange={change} />
      {plan.parts.filter(isSubAssembly).map(sub => {
        const parts = plan.parts.filter(part => part.usedIn === sub.key);
        return parts.length > 0 && <PartList key={sub.key} title={'Parts of one ' + (sub.name || 'sub-assembly')} parts={parts}
          onChange={changePart} onRemove={key => change(removePart(plan, key))} />;
      })}
      <PartList title={'Parts of one ' + (plan.product.name || 'product')} parts={plan.parts.filter(part => part.usedIn === 'product')}
        onChange={changePart} onRemove={key => change(removePart(plan, key))} />
      <p className="text-xs leading-5 text-fg-3">Recipes are saved as drafts. Check them in Product recipes and activate them before production.</p>
    </div>}
  </Modal>;
}

function ProductFields({ plan, onChange }: { plan: ItemPlan; onChange: (plan: ItemPlan) => void }) {
  const { data } = useErp();
  const { product } = plan;
  const set = (values: Partial<ItemPlan['product']>) => onChange({ ...plan, product: { ...product, ...values } });
  const categories = productCategories(data).filter(row => row.status === 'active');
  const category = categories.find(row => row.id === product.categoryId);
  // The name the new category had is kept while an existing one is tried.
  const [suggested] = useState({ categoryName: product.categoryName, categoryPrefix: product.categoryPrefix, specs: product.specs, isNew: !product.categoryId });

  return <section className="space-y-2">
    <h3 className="text-sm font-semibold">Finished product</h3>
    <div className="space-y-3 rounded-lg border border-line p-3">
      {product.itemId ? <p className="text-[13px]"><strong className="font-semibold">{product.name}</strong> is already in your items. Only a new draft recipe is added for it.</p> : <>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" missing={!product.name.trim()}>
            <input className={inputClass} maxLength={120} value={product.name} onChange={event => set({ name: event.target.value })} /></Field>
          <Field label="Product category">
            <Select value={product.categoryId || 'new'} onChange={next => {
              const picked = categories.find(row => row.id === next);
              if (!picked) { set({ ...suggested, categoryId: '', needsMotor: plan.parts.some(isSubAssembly) }); return; }
              const given = Object.entries({ ...suggested.specs, ...product.specs });
              set({ categoryId: picked.id, categoryName: picked.name, categoryPrefix: picked.prefix, needsMotor: picked.needsMotor,
                specs: Object.fromEntries(picked.fields.map(field => {
                  const value = given.find(([key]) => [field.key, field.label].some(name => name.toLowerCase() === key.toLowerCase()))?.[1] ?? '';
                  return [field.key, field.choices && !field.choices.includes(value) ? '' : value];
                })) });
            }} options={[...(suggested.isNew ? [{ value: 'new', label: 'New: ' + suggested.categoryName }] : []), ...categories.map(row => ({ value: row.id, label: row.name }))]} />
          </Field>
          {!category && <>
            <Field label="New category name" missing={!product.categoryName.trim()}>
              <input className={inputClass} maxLength={60} value={product.categoryName} onChange={event => set({ categoryName: event.target.value })} /></Field>
            <Field label="Item code prefix (2 to 5 letters)" missing={!product.categoryPrefix.trim()}>
              <input className={inputClass} maxLength={5} value={product.categoryPrefix} onChange={event => set({ categoryPrefix: event.target.value.toUpperCase() })} /></Field>
          </>}
          {(category ? category.fields : Object.keys(product.specs).map(label => ({ key: label, label, required: false, choices: undefined, type: 'text' }))).map(field =>
            <Field key={field.key} label={field.label} missing={field.required && !product.specs[field.key]?.trim()}>
              {field.choices ? <Select value={product.specs[field.key] ?? ''} placeholder="Choose…" onChange={value => set({ specs: { ...product.specs, [field.key]: value } })}
                options={field.choices.map(value => ({ value, label: value }))} />
                : <input className={inputClass} type={field.type === 'number' ? 'number' : 'text'} step="any" value={product.specs[field.key] ?? ''}
                  onChange={event => set({ specs: { ...product.specs, [field.key]: event.target.value } })} />}
            </Field>)}
        </div>
      </>}
    </div>
  </section>;
}

function PartList({ title, parts, onChange, onRemove }: {
  title: string; parts: PlanPart[]; onChange: (part: PlanPart) => void; onRemove: (key: string) => void;
}) {
  return <section className="space-y-2">
    <h3 className="text-sm font-semibold">{title} <span className="font-normal text-fg-3">· {parts.length}</span></h3>
    {parts.length === 0 ? <p className="text-[13px] text-fg-3">No parts left. Go back to draft them again.</p>
      : <ul className="divide-y divide-line rounded-lg border border-line">
        {parts.map(part => <PartRow key={part.key} part={part} onChange={onChange} onRemove={() => onRemove(part.key)} />)}
      </ul>}
  </section>;
}

function PartRow({ part, onChange, onRemove }: { part: PlanPart; onChange: (part: PlanPart) => void; onRemove: () => void }) {
  const { data } = useErp();
  const type = partType(part.type)!;
  const existing = data.items.find(item => item.id === part.itemId);
  // A sub-assembly stays one, because other lines may be parts of it.
  const matches = data.items.filter(item => item.status === 'active' && item.role !== 'finished_good' && item.role !== 'recoverable_scrap' &&
    (itemKind(item) === 'motor') === isSubAssembly(part));
  const fields = existing ? [] : itemFields(type.kind, type.subtype);

  return <li className="space-y-2.5 p-3" aria-label={part.name || 'New part'}>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2.5 sm:grid-cols-[minmax(0,1fr)_13rem_9.5rem_auto]">
      <Field label="Item" missing={!part.name.trim()} className="col-span-2 sm:col-span-1">
        {existing ? <span className="flex min-h-9 min-w-0 items-center gap-2 text-[13px] text-fg">
          <strong className="truncate font-semibold">{existing.name}</strong><span className="shrink-0 font-mono text-xs text-fg-3">{existing.sku}</span>
        </span> : <input className={inputClass} maxLength={120} value={part.name} onChange={event => onChange({ ...part, name: event.target.value })} />}
      </Field>
      <Field label="Save as" className="col-span-2 sm:col-span-1">
        <Select value={part.itemId || 'new'} searchPlaceholder="Search your items" onChange={next => {
          const picked = data.items.find(item => item.id === next);
          if (!picked) { onChange({ ...retypePart(part, part.type), itemId: '' }); return; }
          onChange({ ...part, itemId: picked.id, name: picked.name, unit: picked.baseUnit,
            type: partType(itemKind(picked) + '.' + picked.profile?.subtype)?.id ?? part.type });
        }} options={[{ value: 'new', label: 'New item' }, ...matches.map(item => ({ value: item.id, label: item.name }))]} />
      </Field>
      <Field label={'Quantity (' + part.unit + ')'} missing={!(part.quantity > 0)}>
        <input className={inputClass} type="number" min={quantityStep(part.unit)} step={quantityStep(part.unit)} value={part.quantity || ''}
          onChange={event => onChange({ ...part, quantity: Number(event.target.value) })} /></Field>
      <button type="button" className={cn(dangerIconButtonClass, 'mb-0.5')} aria-label={'Remove ' + part.name} title="Remove" onClick={onRemove}><Trash2 className="size-4" /></button>
    </div>
    {!existing && <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
      <Field label="Type"><Select value={part.type} onChange={next => onChange(retypePart(part, next))}
        options={typeOptions.filter(option => option.value.startsWith('motor.') === isSubAssembly(part))} /></Field>
      {type.units.length > 1 && <Field label="Unit"><Select value={part.unit} onChange={unit => onChange({ ...part, unit: unit as BaseUnit })}
        options={type.units.map(unit => ({ value: unit, label: UNIT_LABELS[unit] }))} /></Field>}
      {fields.map(field => <Field key={field.key} label={field.label} missing={field.required && !part.specs[field.key]?.trim()}>
        {field.choices ? <Select value={part.specs[field.key] ?? ''} placeholder="Choose…" options={field.choices.map(value => ({ value, label: value }))}
          onChange={value => onChange({ ...part, specs: { ...part.specs, [field.key]: value } })} />
          : <input className={inputClass} value={part.specs[field.key] ?? ''} onChange={event => onChange({ ...part, specs: { ...part.specs, [field.key]: event.target.value } })} />}
      </Field>)}
    </div>}
  </li>;
}
