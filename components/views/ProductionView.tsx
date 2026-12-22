'use client';

import { EditRecordDialog } from './EditRegisterButton';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Factory,
  Pencil,
  Plus,
  Trash2,
} from '@/components/ui/icons';
import { batchLaborCost } from '@/lib/cost-adjustments';
import { ProductionRateAdjustment, ReverseProductionButton } from './ProductionRateAdjustment';
import { useErp } from '@/lib/erp-store';
import {
  calculateProductionCosting,
  formatPKR,
  formatQty,
  getRolePermissions,
} from '@/lib/erp-engine';
import type { CatalogItem, ProductionConsumptionLine, ProductionRun } from '@/lib/erp-types';
import { availableStock, itemKind, quantityStep, roundQuantity } from '@/lib/item-master';
import { itemCategory, productCategories } from '@/lib/product-categories';
import { departmentList } from '@/lib/work-lists';
import { bomReleaseIssue, buildConsumption, canBuildItem, effectiveBom, type MaterialEntry } from '@/lib/manufacturing-boms';
import { batchPieceRate } from '@/lib/piece-rates';
import { formatPayRate, productionCrews } from '@/lib/employee-records';
import { batchWorkerOutput, crewMembers } from '@/lib/worker-output';
import { factoryDate } from '@/lib/procurement';
import { batchScrapLines, canEditProduction, nextProductionNumber, productionScrapValue, type ProductionInput } from '@/lib/production-records';
import {
  Card,
  EmptyState,
  EntrySection,
  Modal,
  PageHeader,
  PageTabs,
  StatusLabel,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';
import { PeriodButton, PeriodNote, inPeriod, periodLabel, useListPeriod } from '@/components/ui/PeriodFilter';
import { Select } from '@/components/ui/Select';

type ScrapEntry = NonNullable<ProductionInput['scrap']>[number];

function QuantityInput({ value, onQuantityChange, ...props }: {
  value: number;
  onQuantityChange: (value: number) => void;
} & Pick<React.ComponentProps<'input'>, 'id' | 'className' | 'min' | 'step'>) {
  return <input {...props} type="number" value={value}
    onFocus={event => { if (value === 0) event.currentTarget.select(); }}
    onChange={event => {
      const input = event.currentTarget;
      const normalized = input.value.replace(/^0+(?=\d)/, '');
      if (normalized !== input.value) input.value = normalized;
      onQuantityChange(Math.max(0, Number(normalized) || 0));
    }} />;
}

function ScrapEditor({ items, entries, onChange }: {
  items: CatalogItem[];
  entries: ScrapEntry[];
  onChange: (entries: ScrapEntry[]) => void;
}) {
  const options = items.filter(item => item.role === 'recoverable_scrap' && item.status === 'active');
  return <section className="space-y-2 border-t border-[var(--erp-card-border)] pt-3">
    <h3 className="text-sm font-semibold">Recoverable scrap</h3>
    {!options.length && <p className="text-xs text-[var(--erp-chart-caption)]">Create a recoverable scrap item in Item Catalog to record it here.</p>}
    {entries.map((entry, index) => {
      const item = options.find(item => item.id === entry.itemId);
      const label = item?.baseUnit ?? 'unit';
      return <div key={index} className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] items-end gap-2">
        <SearchableDropdown aria-label={`Scrap item ${index + 1}`} placeholder="Choose scrap item" value={entry.itemId}
          onChange={itemId => onChange(entries.map((line, i) => i === index ? { ...line, itemId, quantity: 0 } : line))}
          options={options.filter(option => option.id === entry.itemId || !entries.some(line => line.itemId === option.id))
            .map(option => ({ value: option.id, label: option.name, detail: option.sku + ' · ' + option.baseUnit }))} />
        <label className="space-y-1"><span className="block">Quantity ({label})</span>
          <QuantityInput className={inputClass} min={String(quantityStep(item?.baseUnit ?? 'pcs'))} step={String(quantityStep(item?.baseUnit ?? 'pcs'))}
            value={entry.quantity} onQuantityChange={quantity => onChange(entries.map((line, i) => i === index ? { ...line, quantity } : line))} /></label>
        <button type="button" aria-label={`Remove scrap line ${index + 1}`} className="grid size-9 place-items-center rounded-lg text-[var(--erp-danger)] hover:bg-[var(--erp-danger-soft)]"
          onClick={() => onChange(entries.filter((_, i) => i !== index))}><Trash2 className="size-4" aria-hidden="true" /></button>
      </div>;
    })}
    <button type="button" disabled={entries.length >= options.length || entries.some(entry => !entry.itemId)} className={secondaryBtnClass}
      onClick={() => onChange([...entries, { itemId: '', quantity: 0 }])}>Add scrap item</button>
  </section>;
}

function StockShortage({ itemName, required, onHand, unit }: {
  itemName: string;
  required: number;
  onHand: number;
  unit: string;
}) {
  const id = useId();
  const [tooltip, setTooltip] = useState<{
    dialog: HTMLDialogElement;
    left: number;
    top: number;
    width: number;
    above: boolean;
  } | null>(null);

  useEffect(() => {
    if (!tooltip) return;
    const dismiss = () => setTooltip(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [tooltip]);

  function show(trigger: HTMLElement) {
    const dialog = trigger.closest('dialog');
    if (!dialog) return;
    const bounds = dialog.getBoundingClientRect();
    const badge = trigger.getBoundingClientRect();
    const width = Math.min(240, bounds.width - 24);
    const above = badge.top - bounds.top >= 96;
    setTooltip({
      dialog, width, above,
      left: Math.min(bounds.right - width - 12, Math.max(bounds.left + 12, badge.right - width)),
      top: above ? badge.top - 6 : badge.bottom + 6,
    });
  }

  return <>
    <span tabIndex={0} aria-describedby={tooltip ? id : undefined}
      className="inline-flex items-center gap-1 rounded-md bg-[var(--erp-danger-soft)] px-2 py-1 font-semibold text-[var(--erp-danger)] focus-visible:outline-2 focus-visible:outline-offset-2"
      onPointerEnter={event => show(event.currentTarget)}
      onPointerLeave={event => { if (!event.currentTarget.matches(':focus-visible')) setTooltip(null); }}
      onFocus={event => show(event.currentTarget)}
      onBlur={() => setTooltip(null)}
      onKeyDown={event => {
        if (event.key === 'Escape' && tooltip) {
          event.preventDefault();
          setTooltip(null);
        }
      }}>
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
      Short {formatQty(required - onHand, unit)}
    </span>
    {tooltip && createPortal(
      <div id={id} role="tooltip"
        className={cn('pointer-events-none fixed z-[60] rounded-lg bg-inverse px-3 py-2 text-left text-xs leading-relaxed text-white shadow-lg', tooltip.above && '-translate-y-full')}
        style={{ left: tooltip.left, top: tooltip.top, width: tooltip.width }}>
        <p className="font-semibold">Insufficient stock</p>
        <p>{itemName}</p>
        <p>This batch needs {formatQty(required, unit)}. {formatQty(onHand, unit)} on hand.</p>
      </div>, tooltip.dialog)}
  </>;
}

function ProductionBatchForm({ stage, editing, onClose }: {
  stage: ProductionRun['stage'];
  editing?: ProductionRun;
  onClose: () => void;
}) {
  const { data, role, navigate, createAndSaveProductionRun } = useErp();
  const perms = getRolePermissions(role);
  const isWinding = stage === 'winding';
  const level = isWinding ? 1 : 2;
  const date = editing?.date ?? factoryDate();
  const items = useMemo(() => Object.fromEntries(data.items.map(item => [item.id, item])), [data.items]);
  const categories = productCategories(data);
  const categoryOf = (item: CatalogItem) => itemCategory(item, categories)?.id;
  const [family, setFamily] = useState(editing && items[editing.outputItemId] ? categoryOf(items[editing.outputItemId]) ?? '' : '');
  const [output, setOutput] = useState(editing?.outputItemId ?? '');
  const [crewId, setCrewId] = useState(editing?.crewId ?? '');
  const [good, setGood] = useState(editing?.goodQty ?? 0);
  const [rejects, setRejects] = useState(editing?.rejectQty ?? 0);
  const [unitsBy, setUnitsBy] = useState<Record<string, string>>(() => Object.fromEntries((editing?.workerOutput ?? []).map(row => [row.employeeId, String(row.goodQty)])));
  const [planned, setPlanned] = useState(editing?.plannedQty);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [varianceReason, setVarianceReason] = useState(editing?.varianceReason ?? '');
  const [error, setError] = useState('');
  const [scrap, setScrap] = useState<ScrapEntry[]>(() => editing ? batchScrapLines(editing, data.items) : []);
  const [materialEntries, setMaterialEntries] = useState<Record<string, MaterialEntry>>(() => Object.fromEntries(
    (editing?.consumptionLines ?? []).map(line => [line.itemId, {
      issuedQty: line.issuedQty ?? line.actualQty + line.extraRejectedQty, returnedQty: line.returnedQty ?? 0,
      extraRejectedQty: line.extraRejectedQty, receiptRef: line.receiptRef,
    }]),
  ));
  const outputs = data.items.filter(item => canBuildItem(item, level) && (isWinding
    ? !family || !item.profile?.compatibleFanIds?.length || item.profile.compatibleFanIds.some(id => items[id] && categoryOf(items[id]) === family)
    : categoryOf(item) === family));
  const bom = output ? effectiveBom(data.boms, output, level, date) : undefined;
  const recipeIssue = bom ? bomReleaseIssue(bom, data.items, data.boms, date, categories) : undefined;
  const pinnedMismatch = editing?.outputItemId === output && !!bom && editing.bomId !== bom.id;
  const [confirmedRecipe, setConfirmedRecipe] = useState('');
  const batchNumber = editing?.batchNumber ?? nextProductionNumber(data.productionRuns, stage, date);
  const activeRecipe = bom && !recipeIssue && (!pinnedMismatch || confirmedRecipe === bom.id) ? bom : undefined;
  const lines = activeRecipe ? buildConsumption(activeRecipe, good, items, materialEntries) : [];
  const pieceRate = batchPieceRate(data, stage, output, date, editing);
  const scrapValue = productionScrapValue(scrap.map(line => ({ ...line, unit: items[line.itemId]?.baseUnit ?? 'kg', unitCost: items[line.itemId]?.weightedAvgCost ?? 0 })));
  const cost = calculateProductionCosting({ goodQty: good, pieceRate, consumptionLines: lines, scrapValue });
  const copper = lines.filter(line => items[line.itemId] && itemKind(items[line.itemId]) === 'wire');
  const wirePlanned = roundQuantity(copper.reduce((sum, line) => sum + line.proposedQty, 0), 'kg');
  const wireNet = roundQuantity(copper.reduce((sum, line) => sum + line.actualQty, 0), 'kg');
  const crews = productionCrews(data.employees, isWinding ? 'winding' : 'assembly', departmentList(data));
  const crew = crews.find(candidate => candidate.id === crewId) ?? (editing?.crewId === crewId
    ? { id: editing.crewId, name: editing.crewName } : undefined);
  const crewOptions = crew && !crews.some(candidate => candidate.id === crew.id) ? [...crews, crew] : crews;
  const members = crew ? crewMembers(data.employees, crew.id) : [];
  const workerOutput = members.length > 1 ? members.map(member => ({ employeeId: member.id, employeeName: member.name, goodQty: Number(unitsBy[member.id]) || 0 }))
    .filter(row => row.goodQty > 0) : undefined;
  const unitsGiven = workerOutput?.reduce((sum, row) => sum + row.goodQty, 0) ?? good;

  function selectOutput(id: string) {
    setOutput(id);
    setMaterialEntries({});
    setConfirmedRecipe('');
    setError('');
  }

  function changeLine<K extends keyof MaterialEntry>(id: string, field: K, value: MaterialEntry[K]) {
    setMaterialEntries(previous => ({ ...previous, [id]: { ...previous[id], [field]: value } }));
  }

  function submit(targetStatus: ProductionInput['targetStatus']) {
    if (!activeRecipe || !crew) return setError('Choose an output with an effective recipe and a crew.');
    const result = createAndSaveProductionRun({
      editId: editing?.id, targetStatus, stage, outputItemId: output, bomId: activeRecipe.id, crewId: crew.id,
      crewName: crew.name, goodQty: good, plannedQty: planned ?? good + rejects, rejectQty: rejects,
      consumptionLines: lines, pieceRate, scrap, notes, varianceReason, workerOutput,
    });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  const canSave = !!activeRecipe && !!crew && good > 0;
  const inputQuantity = (line: ProductionConsumptionLine, field: keyof MaterialEntry, label: string) => (
    <label className="min-w-0 space-y-1 text-xs"><span className="block">{label} ({line.unit})</span>
      <input aria-label={label + ' for ' + items[line.itemId].name} className={inputClass} type="number" min="0" step={quantityStep(line.unit)}
        value={materialEntries[line.itemId]?.[field] ?? ''} onChange={event =>
          changeLine(line.itemId, field, event.target.value === '' ? undefined : Number(event.target.value))} />
    </label>
  );

  return <Modal open onClose={onClose} expandable maxWidth="max-w-6xl"
    title={isWinding ? 'Record sub-assembly' : 'Record final assembly'}
    subtitle={batchNumber + ' · ' + date}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="basis-full text-sm text-[var(--erp-danger)]">{error}</p>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
      <button type="button" className={secondaryBtnClass} disabled={!canSave} onClick={() => submit('draft')}>Save draft</button>
      <button type="button" className={secondaryBtnClass} disabled={!canSave} onClick={() => submit('pending_approval')}>Submit for approval</button>
      {perms.canApproveProduction && <button type="button" className={primaryBtnClass} disabled={!canSave} onClick={() => submit('posted')}>Post production</button>}
    </div>}>
    <div className="space-y-4">
      <EntrySection title="Product and crew">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm font-medium"><span className="block">Product category {isWinding ? '(optional)' : ''}</span>
            <Select value={family} onChange={next => { setFamily(next); selectOutput(''); }}
              placeholder={isWinding ? 'All sub-assemblies' : 'Choose a product category'}
              options={[...(isWinding ? [{ value: '', label: 'All sub-assemblies' }] : []), ...categories.filter(category => category.status === 'active' || category.id === family).map(category => ({ value: category.id, label: category.name }))]} /></label>
          <div className="space-y-1"><label htmlFor="production-output" className="block text-sm font-medium">{isWinding ? 'Motor or sub-assembly' : 'Product model / variant'}</label>
            <SearchableDropdown id="production-output" value={output} onChange={selectOutput}
              placeholder={isWinding ? 'Choose a motor or sub-assembly' : family ? 'Choose a product model' : 'Choose a category first'}
              options={outputs.map(item => ({ value: item.id, label: item.name, detail: item.sku }))} /></div>
          <div className="space-y-1"><label htmlFor="production-crew" className="block text-sm font-medium">Crew</label>
            <SearchableDropdown id="production-crew" value={crewId} onChange={setCrewId} placeholder="Choose a crew"
              options={crewOptions.map(item => ({ value: item.id, label: item.name }))} />
            {!crewOptions.length && <p className="text-xs text-[var(--erp-chart-caption)]">No {isWinding ? 'sub-assembly' : 'final assembly'} crew yet. In Employees, give a piece-rate worker in a {isWinding ? 'sub-assembly' : 'final assembly'} department a production crew.</p>}</div>
        </div>
      </EntrySection>
      {output && (!bom || recipeIssue) && <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--erp-card-border)] p-3 text-sm">
        <span>{recipeIssue ?? 'No approved recipe is effective for this item.'}</span>
        <button className={secondaryBtnClass} onClick={() => { onClose(); navigate('master_data', 'boms', { selectedId: output }); }}>Open BOMs</button>
      </div>}
      {pinnedMismatch && confirmedRecipe !== bom?.id && <div className="space-y-2 text-sm">
        <p>The recipe saved on this draft differs from the effective revision. Review and enter the materials again.</p>
        <button className={secondaryBtnClass} onClick={() => { setMaterialEntries({}); setConfirmedRecipe(bom?.id ?? ''); }}>Use effective revision</button>
      </div>}
      {activeRecipe && <>
        <EntrySection title="Batch output">
          <div className="grid items-end gap-3 sm:grid-cols-4">
            <div className="text-sm"><span className="block text-xs">BOM revision</span><strong>{activeRecipe.code} · {activeRecipe.revision}</strong></div>
            <label className="space-y-1 text-sm"><span className="block">Accepted units</span>
              <QuantityInput value={good} min="0" step="1" onQuantityChange={setGood} className={inputClass} /></label>
            <label className="space-y-1 text-sm"><span className="block">Rejected units</span>
              <QuantityInput value={rejects} min="0" step="1" onQuantityChange={setRejects} className={inputClass} /></label>
            {isWinding && <label className="space-y-1 text-sm"><span className="block">Planned output</span>
              <input type="number" min="1" step="1" value={planned ?? ''} placeholder={String(good + rejects)} className={inputClass}
                onChange={event => setPlanned(event.target.value ? Number(event.target.value) : undefined)} /></label>}
          </div>
        </EntrySection>
        {members.length > 0 && <EntrySection title="Units made by each person">
          {members.length === 1 ? <p className="text-sm text-[var(--erp-chart-caption)]">
            {members[0].name} is the only person in this crew, so all {good} accepted units and their pay ({formatPayRate(cost.directLaborCost)}) go to them.
          </p> : <div className="space-y-3">
            <p className="text-sm text-[var(--erp-chart-caption)]">Each person is paid for the accepted units they made, at {formatPayRate(pieceRate)} a unit. Needed before the batch is submitted or posted.</p>
            <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
              {members.map(member => {
                const units = Number(unitsBy[member.id]) || 0;
                return <label key={member.id} className="flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{member.name}</span>
                    <span className="block text-xs tabular-nums text-[var(--erp-chart-caption)]">{units ? formatPayRate(Math.round(units * pieceRate * 100) / 100) : 'No units'}</span></span>
                  <input type="number" min="0" step="1" inputMode="numeric" aria-label={'Units made by ' + member.name} value={unitsBy[member.id] ?? ''}
                    onChange={event => { setUnitsBy(previous => ({ ...previous, [member.id]: event.target.value })); setError(''); }}
                    className={cn(inputClass, 'h-9 w-24 text-right tabular-nums')} />
                </label>;
              })}
            </div>
            <p className={cn('text-xs tabular-nums', unitsGiven === good ? 'text-[var(--erp-chart-caption)]' : 'text-[var(--erp-danger)]')}>
              {unitsGiven} of {good} accepted units given{unitsGiven < good ? ` · ${good - unitsGiven} still to give` : unitsGiven > good ? ` · ${unitsGiven - good} too many` : ''}
            </p>
          </div>}
        </EntrySection>}
                <EntrySection title="Material issues and returns">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead><tr>{['Component', 'BOM quantity', 'Issue / return', 'Net used', 'Available / shortage'].map(label =>
                <th key={label} scope="col" className="p-3 text-xs font-medium">{label}</th>)}</tr></thead>
              <tbody className="divide-y divide-[var(--erp-card-border)]">{lines.map((line, index) => {
                const item = items[line.itemId];
                const method = activeRecipe.lines[index].consumptionMode;
                const used = roundQuantity(line.actualQty + line.extraRejectedQty, line.unit);
                const available = availableStock(item);
                const sources = itemKind(item) === 'wire' || itemKind(item) === 'motor' ? data.stockMovements.filter(move =>
                  move.itemId === item.id && move.direction === 'in' && move.date <= date && !move.sourceRef.endsWith(' (REV)') &&
                  (move.sourceType === 'goods_receipt' || move.sourceType === 'motor_winding') &&
                  !data.productionRuns.some(run => run.batchNumber === move.sourceRef && run.status === 'reversed')) : [];
                return <tr key={line.itemId}>
                  <td className="p-3"><strong>{item.name}</strong><div className="text-xs">{item.sku}</div>
                    {sources.length > 0 && <Select aria-label={'Source lot for ' + item.name} className="mt-1" triggerClassName="text-xs" value={line.receiptRef ?? ''}
                      placeholder="Link source receipt / batch" onChange={next => changeLine(line.itemId, 'receiptRef', next || undefined)}
                      options={[{ value: '', label: 'No source linked' }, ...sources.map(move => ({ value: move.sourceRef, label: move.sourceRef, detail: move.lot }))]} />}</td>
                  <td className="p-3">{formatQty(line.proposedQty, line.unit)}</td>
                  <td className="p-3">{method === 'auto_backflush' ? inputQuantity(line, 'extraRejectedQty', 'Extra used') :
                    <div className="grid grid-cols-2 gap-2">{inputQuantity(line, 'issuedQty', 'Issued')}{inputQuantity(line, 'returnedQty', 'Returned')}</div>}</td>
                  <td className="p-3">{formatQty(used, line.unit)}</td>
                  <td className="p-3">{formatQty(available, line.unit)}
                    {used > available + 1e-9 && <div><StockShortage itemName={item.name} required={used} onHand={available} unit={line.unit} /></div>}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </EntrySection>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm"><span className="block">Material variance reason</span>
            <input className={inputClass} value={varianceReason} onChange={event => setVarianceReason(event.target.value)} placeholder="Required for extra use or material variance outside the recipe" /></label>
          <label className="space-y-1 text-sm"><span className="block">Batch notes</span>
            <input className={inputClass} value={notes} onChange={event => setNotes(event.target.value)} /></label>
        </div>
        <ScrapEditor items={data.items} entries={scrap} onChange={setScrap} />
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[var(--erp-card-border)] bg-[var(--erp-navigation)] p-4 text-sm">
          {isWinding && <span>Wire expected <strong>{formatQty(wirePlanned, 'kg')}</strong> · Net used <strong>{formatQty(wireNet, 'kg')}</strong> · Variance <strong>{formatQty(roundQuantity(wireNet - wirePlanned, 'kg'), 'kg')}</strong></span>}
          {perms.canViewUnitCosts && <span>Estimated unit cost <strong>{formatPKR(cost.unitOutputCost)}</strong></span>}
          {pieceRate <= 0 && <button className={secondaryBtnClass} onClick={() => { onClose(); navigate('hr_payroll', 'piece_rates'); }}>Set effective piece rate before posting</button>}
        </div>
      </>}
    </div>
  </Modal>;
}

export function ProductionView() {
  const { route } = useErp();
  return <ProductionRegister key={route.subpage} />;
}

function ProductionRegister() {
  const { data, route, role, navigate, transitionProductionStatus } = useErp();
  const perms = getRolePermissions(role);
  const stage = route.subpage === 'motor_winding' ? 'winding' : route.subpage === 'fan_assembly' ? 'assembly' : undefined;
  const stageTitle = stage === 'winding' ? 'Sub-assembly' : 'Final assembly';
  const stageUnit = stage === 'winding' ? 'sub-assemblies' : 'products';
  const itemsById = useMemo(() => Object.fromEntries(data.items.map(item => [item.id, item])), [data.items]);
  const [runFilter, setRunFilter] = useState(route.filter ?? 'all');
  const [period, setPeriod] = useListPeriod('production:' + (route.subpage || 'production_runs'));
  // Drafts and batches waiting for approval are still work to do, so they show whatever the dates.
  const datedRuns = data.productionRuns.filter(run => run.status === 'draft' || run.status === 'pending_approval' || inPeriod(run.date, period));
  const [entry, setEntry] = useState<{ stage: ProductionRun['stage']; editing?: ProductionRun } | null>(() => {
    const run = stage && data.productionRuns.find(batch => batch.id === route.selectedId && batch.stage === stage);
    return run && canEditProduction(run)
      ? { stage: run.stage, editing: run } : null;
  });
  const [notesEntry, setNotesEntry] = useState<{ run: ProductionRun; limitation?: string } | null>(null);

  function openBatchEditor(run: ProductionRun) {
    if (!canEditProduction(run)) {
      setNotesEntry({ run, limitation: 'Posted quantities are preserved. Reverse the batch before entering a replacement.' });
      return;
    }
    setEntry({ stage: run.stage, editing: run });
  }

  function editAction(run: ProductionRun) {
    if (!canEditProduction(run) && role === 'dispatch_clerk') return null;
    return <IconAction icon={Pencil} label={`Edit batch ${run.batchNumber}`} hint="Edit batch"
      className="text-fg-3 hover:bg-surface-3 hover:text-fg"
      iconClassName="motion-safe:transition-transform motion-safe:group-hover:-rotate-12"
      onClick={() => openBatchEditor(run)} />;
  }

  const entryDialogs = <>
    {entry && <ProductionBatchForm stage={entry.stage} editing={entry.editing} onClose={() => setEntry(null)} />}
    {notesEntry && <EditRecordDialog collection="productionRuns" recordId={notesEntry.run.id}
      reference={notesEntry.run.batchNumber} limitation={notesEntry.limitation} onClose={() => setNotesEntry(null)} />}
  </>;

  if (route.subpage === 'quality_wastage') {
    const periodRuns = data.productionRuns.filter(run => inPeriod(run.date, period));
    const windingRuns = periodRuns.filter((r) => r.stage === 'winding' && r.status === 'posted');
    const totalPlannedCu = windingRuns.reduce((s, r) => s + (r.plannedCopperKg ?? 0), 0);
    const totalActualCu = windingRuns.reduce((s, r) => s + (r.actualCopperKg ?? 0), 0);
    const totalScrapCu = periodRuns.filter(run => run.status === 'posted')
      .flatMap(run => batchScrapLines(run, data.items))
      .filter(line => line.unit === 'kg' && (itemsById[line.itemId]?.profile?.specs.material ?? itemsById[line.itemId]?.name ?? '').toLowerCase().includes('copper'))
      .reduce((total, line) => total + line.quantity, 0);

    return (
      <div className="space-y-5">
        <PageHeader
          title="Rejects & scrap"
          subtitle="Compare expected and actual copper use, and review rejected output and recovered scrap from both stages."
          actions={<PeriodButton period={period} onChange={setPeriod} label="Batch dates" />}
        />
        <PeriodNote period={period} hidden={data.productionRuns.length - periodRuns.length} noun="batch" onShowAll={() => setPeriod(null)} className="-mt-3" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 tabular-nums">
          <Card className="p-4">
            <div className="text-xs text-fg-3">Planned Copper Issued</div>
            <div className="text-xl font-semibold mt-1 tabular-nums">{formatQty(totalPlannedCu, 'kg')}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-fg-3">Actual Copper Used</div>
            <div className="text-xl font-semibold mt-1 tabular-nums">{formatQty(totalActualCu, 'kg')}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-fg-3">Copper Weight Variance</div>
            <div className="text-xl font-semibold mt-1 text-warning tabular-nums">
              +{Math.round((totalActualCu - totalPlannedCu) * 100) / 100} kg
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-fg-3">Posted copper scrap</div>
            <div className="text-xl font-semibold mt-1 text-[var(--erp-success)] tabular-nums">
              {formatQty(totalScrapCu, 'kg')}
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-surface-2 dark:bg-surface text-[11.5px] text-fg-3 border-b border-line dark:border-line">
                <tr>
                  <th className="py-3 px-5 font-medium">Batch</th>
                  <th className="py-3 px-4 font-medium">Stage &amp; Crew</th>
                  <th className="py-3 px-4 font-medium text-right">Good</th>
                  <th className="py-3 px-4 font-medium text-right">Rejects</th>
                  <th className="py-3 px-4 font-medium">Recovered items</th>
                  <th className="py-3 px-4 font-medium text-right">Scrap Credit</th>
                  <th className="py-3 px-5 font-medium">Status</th>
                  <th className="py-3 px-5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-line">
                {periodRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{run.batchNumber}</td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium text-fg dark:text-white">{run.crewName}</span>
                      <span className="text-fg-4"> · {run.stage}</span>
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs text-[var(--erp-success)]">
                      {run.goodQty}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs text-[var(--erp-danger)]">
                      {run.rejectQty}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {batchScrapLines(run, data.items).map(line => <div key={line.itemId}>
                        {itemsById[line.itemId]?.name ?? line.itemId} · {formatQty(line.quantity, line.unit)}
                      </div>)}
                      {!batchScrapLines(run, data.items).length && '—'}
                    </td>
                    <td className="py-3 px-4 text-right tabular-nums text-xs">
                      {formatPKR(run.scrapCredit)}
                    </td>
                    <td className="py-3 px-5">
                      <StatusLabel status={run.status} />
                    </td>
                    <td className="px-5 py-3 align-top">
                      <div className="flex items-center justify-end">{editAction(run)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {entryDialogs}
      </div>
    );
  }

  // =========================================================================
  // DEFAULT SUBPAGE: PRODUCTION RUNS LIST (Draft / Pending Approval / Posted / Reversed)
  // =========================================================================
  const allRuns = stage ? data.productionRuns.filter(run => run.stage === stage) : data.productionRuns;
  const runs = stage ? datedRuns.filter(run => run.stage === stage) : datedRuns;
  const postedRuns = runs.filter(run => run.status === 'posted');
  const focusedRun = !stage && route.selectedId;
  const filteredRuns = (focusedRun ? allRuns : runs).filter(run => focusedRun
    ? run.id === focusedRun
    : runFilter === 'all' || run.status === runFilter);
  const summaries = [
    { label: 'Recorded batches', value: runs.length, detail: periodLabel(period) + ' · all statuses', icon: ClipboardList },
    { label: 'Awaiting approval', value: runs.filter(run => run.status === 'pending_approval').length, detail: 'Submitted batches', icon: Factory },
    { label: `Accepted ${stageUnit}`, value: postedRuns.reduce((total, run) => total + run.goodQty, 0), detail: 'From posted batches', icon: CheckCircle2 },
    { label: `Rejected ${stageUnit}`, value: postedRuns.reduce((total, run) => total + run.rejectQty, 0), detail: 'From posted batches', icon: AlertTriangle },
  ];
  const recordButton = (selectedStage: ProductionRun['stage'], primary: boolean) => (
    <button type="button" onClick={() => setEntry({ stage: selectedStage })}
      className={primary ? primaryBtnClass : secondaryBtnClass}>
      <Plus className="size-4" />
      {selectedStage === 'winding' ? 'Record sub-assembly' : 'Record final assembly'}
    </button>
  );

  return (
    <div className="space-y-5">
      <PageHeader title={stage ? stageTitle : 'Production batches'}
        subtitle={stage === 'winding' ? 'Track motors and other sub-assemblies, material use and batches.'
          : stage === 'assembly' ? 'Track finished products, component use and final assembly batches.'
            : 'Find sub-assembly and final assembly batches, including those waiting for approval.'}
        actions={stage ? recordButton(stage, true) : <>{recordButton('winding', false)}{recordButton('assembly', true)}</>} />

      {stage && <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaries.map(({ label, value, detail, icon: Icon }) => (
          <Card key={label} className="p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4" />{label}</h2>
            <p className="mt-2 text-2xl font-semibold tabular-nums">{value.toLocaleString()}</p>
            <p className="text-sm text-[var(--erp-chart-caption)]">{detail}</p>
          </Card>
        ))}
      </div>}

      {focusedRun ? (
        <button type="button" className={secondaryBtnClass} onClick={() => navigate('production', 'production_runs')}>
          Show all batches
        </button>
      ) : <div className="flex flex-wrap items-center gap-3"><PageTabs
        label="Batch status"
        active={runFilter}
        onChange={setRunFilter}
        tabs={[
          { id: 'all', label: 'All batches', count: runs.length },
          {
            id: 'draft',
            label: 'Draft',
            count: runs.filter((r) => r.status === 'draft').length,
          },
          {
            id: 'pending_approval',
            label: 'Needs approval',
            count: runs.filter((r) => r.status === 'pending_approval').length,
          },
          {
            id: 'posted',
            label: 'Posted',
            count: runs.filter((r) => r.status === 'posted').length,
          },
          {
            id: 'reversed',
            label: 'Reversed',
            count: runs.filter((r) => r.status === 'reversed').length,
          },
        ]}
      /><div className="sm:ml-auto"><PeriodButton period={period} onChange={setPeriod} label="Batch dates" /></div></div>}
      {!focusedRun && <PeriodNote period={period} hidden={allRuns.length - runs.length} noun="batch" onShowAll={() => setPeriod(null)} className="-mt-3" />}

      <Card className="overflow-hidden">
        {filteredRuns.length === 0 ? (
          <EmptyState
            title={runs.length ? "No batches with this status" : allRuns.length ? "No batches in these dates" : "No batches recorded"}
            description={runs.length ? "Choose another status to see more batches." : allRuns.length ? "Choose other dates or show all dates." : "Record a batch to start tracking production output."}
            actionLabel={runs.length ? undefined : stage === 'assembly' ? 'Record final assembly' : 'Record sub-assembly'}
            onAction={runs.length ? undefined : () => setEntry({ stage: stage ?? 'winding' })}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-surface-2 dark:bg-surface text-[11.5px] text-fg-3 border-b border-line dark:border-line">
                <tr>
                  <th className="py-3 px-4 font-medium">Batch #</th>
                  <th className="min-w-[170px] py-3 px-4 font-medium">{stage ? 'Output' : 'Stage & Output'}</th>
                  <th className="min-w-[136px] py-3 px-4 font-medium">Crew</th>
                  <th className="py-3 px-3 font-medium text-right">Good / rejected</th>
                  <th className="py-3 px-3 font-medium text-right">Piecework pay</th>
                  <th className="py-3 px-3 font-medium text-right">Unit cost</th>
                  <th className="py-3 px-3 font-medium">State</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-line">
                {filteredRuns.map((run) => {
                  const out = itemsById[run.outputItemId];
                  return (
                    <tr key={run.id}>
                      <td className="py-3 px-4">
                        <div className="whitespace-nowrap font-mono text-xs font-semibold text-fg dark:text-white">
                          {run.batchNumber}
                        </div>
                        <div className="text-[11px] text-fg-4">{run.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-fg dark:text-white text-xs">
                          {out?.name ?? run.outputItemId}
                        </div>
                        {!stage && <div className="text-[11px] text-fg-4">
                          {run.stage === 'winding' ? 'Sub-assembly' : 'Final assembly'}
                        </div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-fg-2">
                        {run.crewName}
                        <WorkerUnits run={run} />
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs">
                        <span className="font-semibold text-[var(--erp-success)]">{run.goodQty}</span>
                        <span className="text-fg-4"> / </span>
                        <span className="text-[var(--erp-danger)]">{run.rejectQty}</span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs">
                        {perms.canViewPayrollTotals ? formatPKR(batchLaborCost(data, run).total) : 'Restricted'}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums text-xs font-semibold">
                        {perms.canViewUnitCosts ? formatPKR(run.unitOutputCost) : '—'}
                      </td>
                      <td className="py-3 px-3">
                        <StatusLabel status={run.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          {run.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => transitionProductionStatus(run.id, 'pending_approval')}
                              className={secondaryBtnClass}
                            >
                              Send for approval
                            </button>
                          )}
                          {run.status === 'pending_approval' && (
                            <button
                              type="button"
                              disabled={!perms.canApproveProduction}
                              onClick={() => transitionProductionStatus(run.id, 'posted')}
                              className={primaryBtnClass}
                            >
                              Approve &amp; post
                            </button>
                          )}
                          {run.status === 'posted' && perms.canApproveProduction && <ReverseProductionButton run={run} />}
                          {run.status === 'posted' && perms.canViewAccountsCogs && <ProductionRateAdjustment run={run} />}
                          {editAction(run)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {entryDialogs}
    </div>
  );
}

/** Who made a batch's accepted units, under the crew name. */
function WorkerUnits({ run }: { run: ProductionRun }) {
  const { data } = useErp();
  if (run.status === 'reversed') return null;
  const rows = batchWorkerOutput(run, data.employees);
  if (rows) return rows.length > 1 ? <div className="mt-0.5 max-w-56 text-[11px] leading-snug text-fg-4">
    {rows.map(row => row.employeeName + ' ' + row.goodQty).join(' · ')}
  </div> : null;
  return crewMembers(data.employees, run.crewId).length > 1
    ? <div className="mt-0.5 text-[11px] text-warning">Units per person not entered</div> : null;
}
