'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Card, Modal, PageHeader, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { Select } from '@/components/ui/Select';
import { useErp } from '@/lib/erp-store';
import type { CategoryFieldType, ProductCategory } from '@/lib/erp-types';
import { itemCategory, productCategories, type ProductCategoryInput } from '@/lib/product-categories';
import { cn } from '@/lib/utils';

const TYPE_LABELS: Record<CategoryFieldType, string> = { text: 'Text', number: 'Number', choice: 'Pick from a list' };

type DraftField = { key?: string; label: string; type: CategoryFieldType; required: boolean; choices: string };

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', wide && 'sm:col-span-2')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

function CategoryDialog({ category, onClose }: { category?: ProductCategory; onClose: () => void }) {
  const { saveProductCategory } = useErp();
  const [unit, setUnit] = useState<ProductCategory['unit']>(category?.unit ?? 'pcs');
  const [status, setStatus] = useState<ProductCategory['status']>(category?.status ?? 'active');
  const [fields, setFields] = useState<DraftField[]>(category?.fields.map(field => ({
    key: field.key, label: field.label, type: field.type, required: field.required, choices: field.choices?.join(', ') ?? '',
  })) ?? [{ label: 'Model name or code', type: 'text', required: true, choices: '' }]);
  const [error, setError] = useState('');
  const change = (index: number, patch: Partial<DraftField>) =>
    setFields(previous => previous.map((field, i) => i === index ? { ...field, ...patch } : field));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? '').trim();
    const input: ProductCategoryInput = {
      name: value('name'), prefix: value('prefix'), location: value('location'), unit, status,
      needsMotor: form.get('needsMotor') === 'on',
      fields: fields.map(field => ({ key: field.key, label: field.label, type: field.type, required: field.required,
        choices: field.type === 'choice' ? field.choices.split(',') : undefined })),
    };
    const result = saveProductCategory(input, category?.id);
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} title={category ? 'Edit ' + category.name : 'Add product category'} maxWidth="max-w-3xl"
    subtitle="Products in this category are created with these details and code prefix."
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      <button type="button" onClick={onClose} className={secondaryBtnClass}>Cancel</button>
      <button type="submit" form="product-category" className={primaryBtnClass}>Save category</button>
    </div>}>
    <form id="product-category" onSubmit={submit} noValidate className="space-y-5">
      <div className="grid gap-x-3 gap-y-3.5 sm:grid-cols-2">
        <Field label="Category name *" hint="For example, Washing machine, Room heater or Madhani.">
          <input className={inputClass} name="name" maxLength={60} defaultValue={category?.name} />
        </Field>
        <Field label="Item code prefix *" hint="2 to 5 letters. New items get codes like WM-000001. Issued codes never change.">
          <input className={cn(inputClass, 'font-mono uppercase')} name="prefix" maxLength={5} defaultValue={category?.prefix} />
        </Field>
        <Field label="Stock unit">
          <Select value={unit} aria-label="Stock unit" onChange={next => setUnit(next as ProductCategory['unit'])}
            options={[{ value: 'pcs', label: 'Pieces (pcs)' }, { value: 'set', label: 'Sets (set)' }]} />
        </Field>
        <Field label="Default store location *">
          <input className={inputClass} name="location" defaultValue={category?.location ?? 'Finished goods'} />
        </Field>
        <Field label="Status">
          <Select value={status} aria-label="Status" onChange={next => setStatus(next as ProductCategory['status'])}
            options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive (no new products)' }]} />
        </Field>
        <label className="flex items-start gap-2 self-end pb-1 text-sm">
          <input type="checkbox" name="needsMotor" defaultChecked={category?.needsMotor ?? false} className="mt-0.5 size-4 accent-[var(--accent)]" />
          <span><span className="font-medium">Has a motor</span><span className="block text-xs text-fg-3">Its recipes must include a motor or other sub-assembly.</span></span>
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">Product details asked on the item form</legend>
        <p className="text-xs text-fg-3">Item name, unit, status and stock settings are always asked. Add the details that tell this category&rsquo;s products apart.</p>
        {fields.map((field, index) => <div key={index} className="grid gap-2 rounded-lg border border-line p-2.5 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto_auto] sm:items-end">
          <Field label={'Detail ' + (index + 1)}>
            <input aria-label={'Detail ' + (index + 1) + ' label'} className={inputClass} value={field.label} placeholder="For example, Capacity (kg)"
              onChange={event => change(index, { label: event.target.value })} />
          </Field>
          <Field label="Type">
            <Select value={field.type} aria-label={'Detail ' + (index + 1) + ' type'} onChange={next => change(index, { type: next as CategoryFieldType })}
              options={Object.entries(TYPE_LABELS).map(([value, label]) => ({ value, label }))} />
          </Field>
          <label className="flex h-9 items-center gap-2 text-sm">
            <input type="checkbox" checked={field.required} onChange={event => change(index, { required: event.target.checked })} className="size-4 accent-[var(--accent)]" />
            Required
          </label>
          <button type="button" className={secondaryBtnClass} aria-label={'Remove detail ' + (index + 1)}
            onClick={() => setFields(previous => previous.filter((_, i) => i !== index))}>Remove</button>
          {field.type === 'choice' && <Field label="Choices" hint="Separate with commas, for example: Single tub, Twin tub, Automatic" wide>
            <input aria-label={'Detail ' + (index + 1) + ' choices'} className={inputClass} value={field.choices} onChange={event => change(index, { choices: event.target.value })} />
          </Field>}
        </div>)}
        <button type="button" className={secondaryBtnClass}
          onClick={() => setFields(previous => [...previous, { label: '', type: 'text', required: false, choices: '' }])}>Add a detail</button>
      </fieldset>
    </form>
  </Modal>;
}

export function ProductCategoriesView() {
  const { data, role } = useErp();
  const [editing, setEditing] = useState<ProductCategory | 'new' | null>(null);
  const categories = productCategories(data);
  const canManage = role === 'owner_admin' || role === 'production_supervisor';
  const count = (category: ProductCategory) => data.items.filter(item => itemCategory(item, categories)?.id === category.id).length;

  return <div className="space-y-4">
    <PageHeader title="Product categories" subtitle="The kinds of finished product the factory makes. Each category sets the details asked when you add a product, and its item code prefix."
      actions={canManage ? <button type="button" className={primaryBtnClass} onClick={() => setEditing('new')}>Add category</button> : undefined} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {categories.map(category => <Card key={category.id} className="flex flex-col gap-3 p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="truncate text-[15px] font-semibold text-fg">{category.name}</h2>
            <p className="text-xs text-fg-3">
              <span className="font-mono font-semibold text-accent-ink">{category.prefix}-</span>
              {' · '}{category.unit}{' · '}{category.location}{category.needsMotor ? ' · has a motor' : ''}
            </p>
          </div>
          {category.status === 'inactive' && <span className="shrink-0 rounded-md bg-surface-2 px-1.5 py-0.5 text-xs text-fg-3">Inactive</span>}
        </div>
        <p className="text-[13px] leading-5 text-fg-2">
          {category.fields.length ? category.fields.map(field => field.label + (field.required ? ' *' : '')).join(' · ') : 'No extra details'}
        </p>
        <div className="mt-auto flex items-center justify-between gap-2 text-xs text-fg-3">
          <span>{count(category)} {count(category) === 1 ? 'product' : 'products'}</span>
          {canManage && <button type="button" className={secondaryBtnClass} onClick={() => setEditing(category)} aria-label={'Edit ' + category.name}>Edit</button>}
        </div>
      </Card>)}
    </div>
    {editing && <CategoryDialog category={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
  </div>;
}
