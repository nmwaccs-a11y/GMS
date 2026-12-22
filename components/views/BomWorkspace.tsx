'use client';

import { useSaved } from '@/components/ui/saved';
import { useState, type FormEvent } from 'react';
import { Copy, Layers, Pencil, Plus, Trash2 } from '@/components/ui/icons';
import { Card, EmptyState, EntrySection, Modal, PageHeader, PageTabs, StatusLabel, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton, SecondaryButton, iconButtonClass, dangerIconButtonClass } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { explodeBomForBatch, formatPKR, formatQty, getRolePermissions } from '@/lib/erp-engine';
import { itemKind, quantityStep } from '@/lib/item-master';
import { itemCategory, productCategories } from '@/lib/product-categories';
import { canBuildItem, canUseComponent, effectiveBom } from '@/lib/manufacturing-boms';
import { factoryDate } from '@/lib/procurement';
import type { BomLine, BomRevision, ConsumptionMode } from '@/lib/erp-types';
import { Select } from '@/components/ui/Select';

const modes: Record<ConsumptionMode, string> = {
  auto_backflush: 'Fixed BOM quantity', actual_issue: 'Actual issue and return', measured_weight: 'Measured net weight',
};

function BomLineEditor({ bom, editing, onClose }: { bom: BomRevision; editing?: BomLine; onClose: () => void }) {
  const { data, saveBomLine } = useErp();
  const [itemId, setItemId] = useState(editing?.componentItemId ?? '');
  const [mode, setMode] = useState<ConsumptionMode>(editing?.consumptionMode ?? 'auto_backflush');
  const [inGrams, setInGrams] = useState(false);
  const [qty, setQty] = useState(editing?.qtyPerParent.toString() ?? '');
  const [error, setError] = useState('');
  const item = data.items.find(candidate => candidate.id === itemId);
  const wire = item && itemKind(item) === 'wire';
  const output = data.items.find(candidate => candidate.id === bom.parentItemId);
  const options = data.items.filter(candidate => canUseComponent(candidate, bom, output) &&
    !bom.lines.some(line => line.id !== editing?.id && line.componentItemId === candidate.id));

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!item) return setError('Choose an item from Item Master.');
    const form = new FormData(event.currentTarget);
    const issue = saveBomLine(bom.id, {
      id: editing?.id ?? crypto.randomUUID(), componentItemId: itemId, qtyPerParent: Number(qty) / (inGrams ? 1000 : 1),
      unit: item.baseUnit, consumptionMode: wire ? 'measured_weight' : mode,
      allowancePct: Number(form.get('allowance')),
    });
    if (issue) setError(issue); else onClose();
  }

  return <Modal open onClose={onClose} title={editing ? 'Edit component' : 'Add component'} maxWidth="max-w-lg"
    footer={<div className="flex justify-end gap-2"><SecondaryButton onClick={onClose}>Cancel</SecondaryButton>
      <PrimaryButton form="bom-component" type="submit">Save line</PrimaryButton></div>}>
    <form id="bom-component" className="space-y-3" onSubmit={submit}>
      {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
      <SearchableDropdown aria-label="Component from Item Master" value={itemId} placeholder="Find an active item by name or code"
        options={options.map(candidate => ({ value: candidate.id, label: candidate.name, detail: [candidate.sku, candidate.specNote, ...Object.values(candidate.profile?.specs ?? {}), candidate.baseUnit].filter(Boolean).join(' · ') }))}
        onChange={value => { setItemId(value); setInGrams(false); setMode('auto_backflush'); setQty(''); }} />
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-sm font-medium"><span className="block">Quantity per accepted unit</span>
          <input className={inputClass} type="number" required value={qty} min={item && !inGrams ? quantityStep(item.baseUnit) : 1}
            step={item && !inGrams ? quantityStep(item.baseUnit) : 1} onChange={event => setQty(event.target.value)} /></label>
        <label className="space-y-1 text-sm font-medium"><span className="block">Entry unit</span>
          <Select value={inGrams ? 'g' : item?.baseUnit ?? ''} disabled={!wire} placeholder="Select an item"
            options={[...(item ? [{ value: item.baseUnit, label: item.baseUnit }] : []), ...(wire ? [{ value: 'g', label: 'g' }] : [])]}
            onChange={next => {
              const grams = next === 'g';
              setInGrams(grams);
              if (qty) setQty(String(Math.round(Number(qty) * (grams ? 1000 : 1)) / (grams ? 1 : 1000)));
            }} /></label>
      </div>
      <label className="space-y-1 text-sm font-medium"><span className="block">Issue method</span>
        <Select value={wire ? 'measured_weight' : mode} disabled={!!wire} onChange={next => setMode(next as ConsumptionMode)}
          options={Object.entries(modes).filter(([key]) => key !== 'measured_weight' || item?.baseUnit === 'kg').map(([key, label]) => ({ value: key, label }))} /></label>
      <label className="space-y-1 text-sm font-medium"><span className="block">Planning allowance (%)</span>
        <input className={inputClass} name="allowance" type="number" min="0" max="100" step="0.01" defaultValue={editing?.allowancePct ?? 0} /></label>
      <p className="text-xs text-[var(--erp-chart-caption)]">The allowance affects planning only. Fixed stock issues use the recipe quantity.</p>
    </form>
  </Modal>;
}

function RecipeDetails({ bom, save }: { bom: BomRevision; save: (date: string, notes: string) => boolean }) {
  const [date, setDate] = useState(bom.effectiveDate);
  const [notes, setNotes] = useState(bom.notes);
  const [saved, showSaved] = useSaved();
  return <form className="grid items-end gap-3 p-4 md:grid-cols-[10rem_1fr_auto]" onSubmit={event => { event.preventDefault(); if (save(date, notes)) showSaved(); }}>
    <label className="space-y-1 text-sm"><span className="block font-medium">Effective from</span>
      <DateField required value={date} onChange={event => setDate(event.target.value)} className={inputClass} /></label>
    <label className="space-y-1 text-sm"><span className="block font-medium">Recipe notes</span>
      <input value={notes} onChange={event => setNotes(event.target.value)} className={inputClass} /></label>
    <SecondaryButton type="submit" saved={saved}>Save details</SecondaryButton>
  </form>;
}

export function BomWorkspace() {
  const { data, role, route, navigate, createBom, copyBomRevision, saveBomDetails, removeBomComponent, activateBomRevision } = useErp();
  const initialItem = data.items.find(item => item.id === route.selectedId);
  const [level, setLevel] = useState<BomRevision['level']>(initialItem?.role === 'subassembly' ? 1 : 2);
  const [family, setFamily] = useState('all');
  const categories = productCategories(data);
  const [outputId, setOutputId] = useState(initialItem?.id ?? '');
  const [revisionId, setRevisionId] = useState('');
  const [batchSize, setBatchSize] = useState(1);
  const [expanded, setExpanded] = useState(false);
  const [lineEditor, setLineEditor] = useState<{ editing?: BomLine }>();
  const [error, setError] = useState('');
  const { canApproveProduction: canManage, canViewUnitCosts } = getRolePermissions(role);
  const outputs = data.items.filter(item => canBuildItem(item, level) && (family === 'all' || itemCategory(item, categories)?.id === family));
  const output = outputs.find(item => item.id === outputId);
  const revisions = data.boms.filter(bom => bom.level === level && bom.parentItemId === output?.id)
    .sort((a, b) => parseInt(b.revision.slice(1)) - parseInt(a.revision.slice(1)));
  const bom = revisions.find(revision => revision.id === revisionId)
    ?? (output && effectiveBom(data.boms, output.id, level, factoryDate())) ?? revisions[0];
  const items = Object.fromEntries(data.items.map(item => [item.id, item]));
  const preview = bom ? explodeBomForBatch(bom, batchSize, items) : null;
  const editable = canManage && bom?.status === 'draft';

  function select(next: BomRevision | { error: string }) {
    if ('error' in next) setError(next.error);
    else { setError(''); setRevisionId(next.id); }
  }

  return <div className="space-y-4">
    <PageHeader title="Product recipes" subtitle="The bill of materials (BOM) for each finished product and sub-assembly."
      actions={<SecondaryButton type="button" onClick={() => navigate('master_data', 'items')}>Items</SecondaryButton>} />
    <PageTabs label="Recipe types" tabs={[{ id: '2', label: 'Finished product BOMs' }, { id: '1', label: 'Sub-assembly BOMs' }]} active={String(level)}
      onChange={value => { setLevel(value === '1' ? 1 : 2); setFamily('all'); setOutputId(''); setRevisionId(''); setError(''); }} />
    <EntrySection title="Product and revision">
      <div className="grid items-end gap-3 md:grid-cols-3">
        {level === 2 && <label className="space-y-1 text-sm"><span className="block font-medium">Product category</span>
          <Select value={family} onChange={next => { setFamily(next); setOutputId(''); setRevisionId(''); setError(''); }}
            options={[{ value: 'all', label: 'All categories' }, ...categories.map(category => ({ value: category.id, label: category.name }))]} /></label>}
        <div className="space-y-1"><label htmlFor="bom-output" className="block text-sm font-medium">{level === 2 ? 'Product model / variant' : 'Motor or sub-assembly'}</label>
          <SearchableDropdown id="bom-output" options={outputs.map(item => ({ value: item.id, label: item.name, detail: [item.sku, item.profile?.specs.model].filter(Boolean).join(' · ') }))}
            placeholder="Choose an item" value={outputId} onChange={value => { setOutputId(value); setRevisionId(''); setError(''); }} /></div>
        {revisions.length > 0 && <label className="space-y-1 text-sm"><span className="block font-medium">Revision</span>
          <Select value={bom?.id ?? ''} onChange={next => { setRevisionId(next); setError(''); }}
            options={revisions.map(revision => ({ value: revision.id, label: revision.revision + ' · ' + revision.status + ' · ' + revision.effectiveDate }))} /></label>}
      </div>
      {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
    </EntrySection>
    {!bom || !preview ? <Card className="p-5">
      <EmptyState title={output ? 'No recipe for this item' : 'Choose a production output'}
        description={output ? 'Create a draft and add the approved components from Item Master.' : 'Only active, manufactured items are available.'}
        actionLabel={output && canManage ? 'Create BOM' : undefined}
        onAction={output && canManage ? () => select(createBom(output.id, level)) : undefined} />
    </Card> : <Card className="divide-y divide-[var(--erp-card-border)] overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div><div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{bom.code} · {bom.revision}</h2><StatusLabel status={bom.status} /></div>
          <p className="text-xs text-[var(--erp-chart-caption)]">{bom.lines.length} direct components · Effective {bom.effectiveDate}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          {canManage && !editable && <SecondaryButton onClick={() => select(copyBomRevision(bom.id))}><Copy className="size-4" /> New revision</SecondaryButton>}
          {editable && <SecondaryButton onClick={() => setLineEditor({})}><Plus className="size-4" /> Add component</SecondaryButton>}
          {editable && <PrimaryButton onClick={() => setError(activateBomRevision(bom.id) ?? '')}>Approve & activate</PrimaryButton>}
        </div>
      </div>
      {editable ? <RecipeDetails key={bom.id} bom={bom} save={(date, notes) => {
        const failure = saveBomDetails(bom.id, date, notes);
        setError(failure ?? '');
        return !failure;
      }} />
        : bom.notes && <p className="px-4 py-2 text-sm">{bom.notes}</p>}
      <div className="flex flex-wrap items-center gap-3 bg-[var(--erp-register-hover)] p-4">
        <label className="flex items-center gap-2 text-sm">Preview batch
          <input className={inputClass + ' w-24'} aria-label="Preview batch quantity" type="number" min="1" step="1" value={batchSize}
            onChange={event => setBatchSize(Math.max(1, Math.floor(Number(event.target.value) || 1)))} /></label>
        {canViewUnitCosts && <span className="text-sm">Estimated materials {formatPKR(preview.totalMaterialCost)}</span>}
        {level === 2 && <SecondaryButton onClick={() => setExpanded(value => !value)}><Layers className="size-4" />
          {expanded ? 'Hide motor inputs' : 'Show motor inputs'}</SecondaryButton>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[660px] text-left text-sm">
          <thead><tr>{['Component', 'Per output', 'Issue method', 'Required incl. allowance', 'On hand', 'Shortage', ...(editable ? ['Actions'] : [])]
            .map(label => <th key={label} scope="col" className="whitespace-nowrap p-3 text-xs font-medium">{label}</th>)}</tr></thead>
          <tbody className="divide-y divide-[var(--erp-card-border)]">{preview.rows.map(row => <tr key={row.lineId}>
            <td className="p-3"><span className="font-medium">{row.name}</span><div className="font-mono text-xs">{row.sku}</div></td>
            <td className="p-3">{formatQty(row.qtyPerParent, row.unit)}</td><td className="p-3">{modes[row.consumptionMode as ConsumptionMode]}</td>
            <td className="p-3">{formatQty(row.requiredQty, row.unit)}</td><td className="p-3">{formatQty(row.onHand, row.unit)}</td>
            <td className="p-3">{row.shortageQty ? formatQty(row.shortageQty, row.unit) : '—'}</td>
            {editable && <td className="p-3"><div className="flex gap-2">
              <button type="button" className={iconButtonClass} aria-label={'Edit ' + row.name} onClick={() => setLineEditor({ editing: bom.lines.find(line => line.id === row.lineId) })}><Pencil className="size-4" /></button>
              <button type="button" className={dangerIconButtonClass} aria-label={'Remove ' + row.name} onClick={() => removeBomComponent(bom.id, row.lineId)}><Trash2 className="size-4" /></button>
            </div></td>}
          </tr>)}</tbody>
        </table>
      </div>
      {!bom.lines.length && <p className="p-4 text-sm">Add components from Item Master to complete this recipe.</p>}
      {expanded && level === 2 && <div className="space-y-2 p-4">
        <h3 className="text-sm font-semibold">Upstream motor requirements for planning</h3>
        {bom.lines.filter(line => items[line.componentItemId]?.role === 'subassembly').map(line => {
          const motor = items[line.componentItemId];
          const recipe = effectiveBom(data.boms, motor.id, 1, factoryDate());
          return <div key={line.id} className="text-sm"><strong>{motor.name}</strong>
            {recipe ? <ul className="list-disc pl-5">{explodeBomForBatch(recipe, batchSize * line.qtyPerParent, items).rows.map(row =>
              <li key={row.lineId}>{row.name} · {formatQty(row.requiredQty, row.unit)}</li>)}</ul>
              : <p>No effective winding recipe. Assembly can still issue stocked motors.</p>}</div>;
        })}
      </div>}
    </Card>}
    {lineEditor && bom && <BomLineEditor bom={bom} editing={lineEditor.editing} onClose={() => setLineEditor(undefined)} />}
  </div>;
}
