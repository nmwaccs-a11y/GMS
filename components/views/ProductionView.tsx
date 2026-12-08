'use client';

import { EditRecordDialog } from './EditRegisterButton';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  ClipboardList,
  Factory,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import {
  calculateProductionCosting,
  formatPKR,
  formatQty,
  getRolePermissions,
} from '@/lib/erp-engine';
import type { CatalogItem, ProductionConsumptionLine, ProductionRun } from '@/lib/erp-types';
import { batchPieceRate } from '@/lib/piece-rates';
import { factoryDate } from '@/lib/procurement';
import { batchScrapLines, canEditProduction, nextProductionNumber, productionCorrectionBase, productionScrapValue, type ProductionInput } from '@/lib/production-records';
import {
  Card,
  EmptyState,
  Modal,
  PageHeader,
  PageTabs,
  StatusLabel,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';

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
          <QuantityInput className={inputClass} min={item?.baseUnit === 'kg' ? '0.01' : '1'} step={item?.baseUnit === 'kg' ? '0.01' : '1'}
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
        className={cn('pointer-events-none fixed z-[60] rounded-lg bg-[#111114] px-3 py-2 text-left text-xs leading-relaxed text-white shadow-lg', tooltip.above && '-translate-y-full')}
        style={{ left: tooltip.left, top: tooltip.top, width: tooltip.width }}>
        <p className="font-semibold">Insufficient stock</p>
        <p>{itemName}</p>
        <p>This batch needs {formatQty(required, unit)}. {formatQty(onHand, unit)} on hand.</p>
      </div>, tooltip.dialog)}
  </>;
}

function ProductionStockChecklist({ lines, availableItems }: {
  lines: ProductionConsumptionLine[];
  availableItems: Record<string, CatalogItem>;
}) {
  const requiredByItem = new Map<string, number>();
  for (const line of lines) {
    requiredByItem.set(line.itemId, (requiredByItem.get(line.itemId) ?? 0) + line.actualQty + line.extraRejectedQty);
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[var(--erp-card-border)]">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] text-[var(--erp-chart-caption)]">
          <tr>
            <th scope="col" className="px-3 py-2.5 font-medium">Component leaving stock</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Planned</th>
            <th scope="col" className="px-3 py-2.5 text-right font-medium">Actual</th>
            <th scope="col" className="whitespace-nowrap px-3 py-2.5 text-right font-medium">Stock after batch</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--erp-card-border)]">
          {lines.map(line => {
            const item = availableItems[line.itemId];
            const onHand = item?.onHand ?? 0;
            const actual = line.actualQty + line.extraRejectedQty;
            const required = requiredByItem.get(line.itemId) ?? actual;
            const remaining = onHand - required;
            return (
              <tr key={line.itemId}>
                <th scope="row" className="min-w-36 px-3 py-2.5 text-left font-medium">
                  <span className="block">{item?.name ?? line.itemId}</span>
                  {item && <span className="mt-0.5 block font-mono text-[11px] font-normal text-[var(--erp-chart-caption)]">{item.sku}</span>}
                </th>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{formatQty(line.proposedQty, line.unit)}</td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                  {formatQty(actual, line.unit)}
                  {line.extraRejectedQty > 0 && <span className="mt-0.5 block text-[11px] font-normal text-[var(--erp-chart-caption)]">
                    Includes {formatQty(line.extraRejectedQty, line.unit)} rejected
                  </span>}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                  {remaining < -0.000001
                    ? <StockShortage itemName={item?.name ?? line.itemId} required={required} onHand={onHand} unit={line.unit} />
                    : <span className="font-medium">{formatQty(Math.max(0, remaining), line.unit)} left</span>}
                  <span className="mt-0.5 block text-[11px] text-[var(--erp-chart-caption)]">{formatQty(onHand, line.unit)} on hand</span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ProductionBatchForm({ stage, editing, onClose }: {
  stage: ProductionRun['stage'];
  editing?: ProductionRun;
  onClose: () => void;
}) {
  const { data, role, createAndSaveProductionRun } = useErp();
  const perms = getRolePermissions(role);

  const itemsById = useMemo(
    () => Object.fromEntries(data.items.map((i) => [i.id, i])),
    [data.items]
  );

  // Motor Winding Posting State
  const preferredCopper =
    data.items.find((i) => i.sku === 'RM-CU-24G') ??
    data.items.find((i) => i.sku === 'RM-CU-26G') ??
    data.items[0];
  const winding = editing?.stage === 'winding' ? editing : undefined;
  const assembly = editing?.stage === 'assembly' ? editing : undefined;
  const [wdgCrewId, setWdgCrewId] = useState(winding?.crewId ?? 'crew-rasheed');
  const [wdgCopperId, setWdgCopperId] = useState(winding?.consumptionLines.find(line => line.unit === 'kg')?.itemId ?? preferredCopper?.id ?? 'item-cu-26');
  const [wdgPlannedMotors, setWdgPlannedMotors] = useState(winding?.plannedQty ?? 0);
  const [wdgGoodMotors, setWdgGoodMotors] = useState(winding?.goodQty ?? 0);
  const [wdgRejects, setWdgRejects] = useState(winding?.rejectQty ?? 0);
  const [wdgPlannedCopperKg, setWdgPlannedCopperKg] = useState(winding?.plannedCopperKg ?? 0);
  const [wdgActualCopperKg, setWdgActualCopperKg] = useState(winding?.actualCopperKg ?? 0);
  const wdgPieceRate = batchPieceRate(data, 'winding', winding?.outputItemId ?? 'item-mtr-56', winding?.date ?? factoryDate(), winding);
  const [wdgScrap, setWdgScrap] = useState<ScrapEntry[]>(() => winding ? batchScrapLines(winding, data.items) : []);

  // Fan Assembly Posting State
  const [asmModelId, setAsmModelId] = useState(assembly?.outputItemId ?? 'item-fan-56d');
  const [asmBomId, setAsmBomId] = useState(
    assembly?.bomId ?? data.boms.find(bom => bom.level === 2 && bom.parentItemId === asmModelId && bom.status === 'active')?.id ?? ''
  );
  const assemblyRecipes = data.boms.filter(bom => bom.level === 2 && (
    (bom.parentItemId === asmModelId && bom.status === 'active') ||
    (assembly?.outputItemId === asmModelId && bom.id === assembly.bomId)
  ));

  function changeAssemblyModel(modelId: string) {
    setAsmModelId(modelId);
    setAsmBomId(data.boms.find(bom => bom.level === 2 && bom.parentItemId === modelId && bom.status === 'active')?.id ?? '');
  }
  const [asmCrewId, setAsmCrewId] = useState(assembly?.crewId ?? 'crew-imran');
  const [asmGoodFans, setAsmGoodFans] = useState(assembly?.goodQty ?? 0);
  const [asmRejectFans, setAsmRejectFans] = useState(assembly?.rejectQty ?? 0);
  const [asmExtraCapReject, setAsmExtraCapReject] = useState(assembly ? assembly.consumptionLines.find(line => line.itemId === 'item-cap-25')?.extraRejectedQty ?? 0 : 0);
  const [asmScrap, setAsmScrap] = useState<ScrapEntry[]>(() => assembly ? batchScrapLines(assembly, data.items) : []);
  const asmPieceRate = batchPieceRate(data, 'assembly', asmModelId, assembly?.date ?? factoryDate(), assembly);
  const [saveError, setSaveError] = useState('');
  const [correctionReason, setCorrectionReason] = useState('');
  const correcting = editing?.status === 'posted';
  const availableItems = useMemo(() => {
    if (editing?.status !== 'posted') return itemsById;
    try {
      return Object.fromEntries(productionCorrectionBase(data, editing).data.items.map(item => [item.id, item]));
    } catch {
      return itemsById;
    }
  }, [data, editing, itemsById]);
  const [batchNotes, setBatchNotes] = useState(editing?.notes ?? '');
  const isWinding = stage === 'winding';
  const batchNumber = editing?.batchNumber ?? nextProductionNumber(data.productionRuns, stage, factoryDate());
  const batchReference = (
    <div className="space-y-0.5 sm:text-right">
      <p className="text-xs text-[var(--erp-chart-caption)]">Batch number</p>
      <p className="font-mono text-sm font-semibold">{batchNumber}</p>
    </div>
  );
  const scrapValue = (entries: ScrapEntry[]) => productionScrapValue(entries.map(line => ({
    ...line, unit: itemsById[line.itemId]?.baseUnit ?? 'kg', unitCost: itemsById[line.itemId]?.weightedAvgCost ?? 0,
  })));
  const windingScrapValue = scrapValue(wdgScrap);
  const assemblyScrapValue = scrapValue(asmScrap);

  const windingCrews = [
    { id: 'crew-rasheed', name: 'Ustad Rasheed Winding Crew' },
    { id: 'crew-nadeem', name: 'Nadeem Winding Crew B' },
  ];
  const assemblyCrews = [
    { id: 'crew-imran', name: 'Imran Assembly Line B' },
    { id: 'crew-asif', name: 'Asif Assembly & Packing Crew' },
  ];

  // Live Winding Consumption & Posting Preview
  const wdgConsumptionLines: ProductionConsumptionLine[] = useMemo(() => {
    const cu = itemsById[wdgCopperId] ?? preferredCopper;
    const stator = itemsById['item-stator-108'];
    const varnish = itemsById['item-varnish'];
    if (winding && wdgCopperId === winding.consumptionLines.find(line => line.unit === 'kg')?.itemId &&
      wdgPlannedCopperKg === winding.plannedCopperKg && wdgActualCopperKg === winding.actualCopperKg &&
      wdgPlannedMotors === winding.plannedQty && wdgGoodMotors === winding.goodQty && wdgRejects === winding.rejectQty) {
      return winding.consumptionLines;
    }
    return [
      {
        itemId: cu?.id ?? 'item-cu-26',
        proposedQty: wdgPlannedCopperKg,
        actualQty: wdgActualCopperKg,
        extraRejectedQty: 0,
        unit: 'kg',
        unitCost: cu?.weightedAvgCost ?? 3275,
      },
      {
        itemId: 'item-stator-108',
        proposedQty: wdgPlannedMotors,
        actualQty: wdgGoodMotors + wdgRejects,
        extraRejectedQty: 0,
        unit: 'pcs',
        unitCost: stator?.weightedAvgCost ?? 620,
      },
      {
        itemId: 'item-varnish',
        proposedQty: wdgPlannedMotors,
        actualQty: wdgGoodMotors + wdgRejects,
        extraRejectedQty: 0,
        unit: 'set',
        unitCost: varnish?.weightedAvgCost ?? 95,
      },
    ];
  }, [
    itemsById,
    preferredCopper,
    wdgActualCopperKg,
    wdgCopperId,
    wdgGoodMotors,
    wdgPlannedCopperKg,
    wdgPlannedMotors,
    wdgRejects,
    winding,
  ]);

  const wdgCosting = useMemo(
    () =>
      calculateProductionCosting({
        goodQty: wdgGoodMotors,
        pieceRate: wdgPieceRate,
        consumptionLines: wdgConsumptionLines,
        scrapValue: windingScrapValue,
      }),
    [wdgConsumptionLines, wdgGoodMotors, wdgPieceRate, windingScrapValue]
  );

  // Live Assembly Consumption & Posting Preview
  const selectedAsmBom = assemblyRecipes.find(bom => bom.id === asmBomId);
  const buildAssemblyConsumption = (): ProductionConsumptionLine[] => {
    if (assembly && asmBomId === assembly.bomId && asmGoodFans === assembly.goodQty) {
      return assembly.consumptionLines.map(line => line.itemId === 'item-cap-25'
        ? { ...line, extraRejectedQty: asmExtraCapReject }
        : line);
    }
    if (!selectedAsmBom) return [];
    return selectedAsmBom.lines.map((l) => {
      const comp = itemsById[l.componentItemId];
      const proposed = Math.round(l.qtyPerParent * asmGoodFans * 100) / 100;
      const extraRej = l.componentItemId === 'item-cap-25' ? asmExtraCapReject : 0;
      return {
        itemId: l.componentItemId,
        proposedQty: proposed,
        actualQty: proposed,
        extraRejectedQty: extraRej,
        unit: l.unit,
        unitCost: comp?.weightedAvgCost ?? 0,
      };
    });
  };
  const asmConsumptionLines = buildAssemblyConsumption();
  const asmCosting = calculateProductionCosting({
    goodQty: asmGoodFans,
    pieceRate: asmPieceRate,
    consumptionLines: asmConsumptionLines,
    scrapValue: assemblyScrapValue,
  });

  const submitWinding = (targetStatus: ProductionInput['targetStatus']) => {
    const crew = windingCrews.find((c) => c.id === wdgCrewId) ?? windingCrews[0];
    const result = createAndSaveProductionRun({
      editId: winding?.id,
      correctionReason,
      scrap: wdgScrap,
      stage: 'winding',
      outputItemId: winding?.outputItemId ?? 'item-mtr-56',
      bomId: winding?.bomId ?? 'bom-mtr-56-r1',
      crewId: crew.id,
      crewName: crew.name,
      plannedQty: wdgPlannedMotors,
      goodQty: wdgGoodMotors,
      rejectQty: wdgRejects,
      plannedCopperKg: wdgPlannedCopperKg,
      actualCopperKg: wdgActualCopperKg,
      consumptionLines: wdgConsumptionLines,
      pieceRate: wdgPieceRate,
      targetStatus,
      notes: batchNotes,
    });
    if ('error' in result) {
      setSaveError(result.error);
      return;
    }
    onClose();
  };

  const submitAssembly = (targetStatus: ProductionInput['targetStatus']) => {
    if (!selectedAsmBom) {
      setSaveError('Choose an assembly recipe for this fan model before saving.');
      return;
    }
    const crew = assemblyCrews.find((c) => c.id === asmCrewId) ?? assemblyCrews[0];
    const result = createAndSaveProductionRun({
      editId: assembly?.id,
      correctionReason,
      scrap: asmScrap,
      stage: 'assembly',
      outputItemId: asmModelId,
      bomId: asmBomId,
      crewId: crew.id,
      crewName: crew.name,
      plannedQty: asmGoodFans + asmRejectFans,
      goodQty: asmGoodFans,
      rejectQty: asmRejectFans,
      consumptionLines: asmConsumptionLines,
      pieceRate: asmPieceRate,
      targetStatus,
      notes: batchNotes,
    });
    if ('error' in result) {
      setSaveError(result.error);
      return;
    }
    onClose();
  };

  const notesField = <label className="block space-y-1 text-sm font-medium">Batch notes
    <textarea className={inputClass} rows={2} value={batchNotes} onChange={event => setBatchNotes(event.target.value)} />
  </label>;
  const correctionField = correcting && <label className="block space-y-1 text-sm font-medium">Reason for correction
    <textarea className={inputClass} rows={2} value={correctionReason}
      onChange={event => setCorrectionReason(event.target.value)} />
  </label>;

  const submit = isWinding ? submitWinding : submitAssembly;
  const goodQty = isWinding ? wdgGoodMotors : asmGoodFans;
  const pieceRate = isWinding ? wdgPieceRate : asmPieceRate;
  const footer = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {saveError && <p role="alert" className="basis-full text-sm text-[var(--erp-danger)]">{saveError}</p>}
      {pieceRate <= 0 && <p className="basis-full text-sm text-[var(--erp-danger)]">Set an effective piece rate for this output model before posting.</p>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
      {editing ? (
        <button type="button" className={primaryBtnClass}
          disabled={correcting && !correctionReason.trim()}
          onClick={() => submit(editing.status === 'reversed' ? 'draft' : editing.status)}>
          Update batch
        </button>
      ) : (
        <>
          <button type="button" className={secondaryBtnClass} onClick={() => submit('draft')}>Save draft</button>
          <button type="button" className={secondaryBtnClass} disabled={goodQty <= 0} onClick={() => submit('pending_approval')}>Send for approval</button>
          {perms.canApproveProduction && <button type="button" className={primaryBtnClass}
            disabled={goodQty <= 0} onClick={() => submit('posted')}>
            <CheckCircle2 className="size-4" /> Post batch
          </button>}
        </>
      )}
    </div>
  );

  if (isWinding) {
    const copperVariance = Math.round((wdgActualCopperKg - wdgPlannedCopperKg) * 100) / 100;
    const hasShortage = wdgConsumptionLines.some(
      (l) => l.actualQty + l.extraRejectedQty - (availableItems[l.itemId]?.onHand ?? 0) > 0.000001
    );

    return (
      <Modal open onClose={onClose} expandable compact maxWidth="max-w-7xl"
        title={editing ? 'Edit motor winding batch' : 'Record motor winding'}
        subtitle="Review material use, recovered scrap and motor output before posting." headerActions={batchReference} footer={footer}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left: Winding Entry Form */}
          <Card className="min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
                Winding Batch Details
              </h2>
              {!editing && <button
                type="button"
                onClick={() => {
                  const c24 = data.items.find((i) => i.sku === 'RM-CU-24G');
                  if (c24) setWdgCopperId(c24.id);
                  setWdgCrewId('crew-rasheed');
                  setWdgPlannedMotors(100);
                  setWdgGoodMotors(98);
                  setWdgRejects(2);
                  setWdgPlannedCopperKg(48.0);
                  setWdgActualCopperKg(49.2);
                  setWdgScrap(data.items.some(item => item.id === 'item-scrap-cu' && item.status === 'active') ? [{ itemId: 'item-scrap-cu', quantity: 0.9 }] : []);
                }}
                className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
              >
                Use sample batch
              </button>}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="wdg-crew" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Winding Worker / Crew
                </label>
                <SearchableDropdown id="wdg-crew" placeholder="Choose a winding crew" value={wdgCrewId}
                  onChange={setWdgCrewId}
                  options={windingCrews.map(crew => ({ value: crew.id, label: crew.name }))} />
              </div>
              <div>
                <label htmlFor="wdg-copper" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Copper wire
                </label>
                <SearchableDropdown id="wdg-copper" placeholder="Choose copper wire" value={wdgCopperId}
                  onChange={setWdgCopperId}
                  options={data.items.filter(item => item.baseUnit === 'kg' && item.role === 'raw_material').map(item => ({ value: item.id, label: item.sku, detail: `${item.name} · ${item.onHand} kg in stock` }))} />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              <div>
                <label htmlFor="wdg-planned-m" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Planned Motors
                </label>
                <QuantityInput
                  id="wdg-planned-m"
                  value={wdgPlannedMotors}
                  onQuantityChange={n => {
                    setWdgPlannedMotors(n);
                    setWdgPlannedCopperKg(Math.round(n * 0.48 * 100) / 100);
                  }}
                  className={cn(inputClass, 'font-mono')}
                />
              </div>
              <div>
                <label htmlFor="wdg-good-m" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Accepted motors
                </label>
                <QuantityInput
                  id="wdg-good-m"
                  value={wdgGoodMotors}
                  onQuantityChange={setWdgGoodMotors}
                  className={cn(inputClass, 'font-mono font-semibold')}
                />
              </div>
              <div>
                <label htmlFor="wdg-rej" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                  Rejected Coils
                </label>
                <QuantityInput
                  id="wdg-rej"
                  value={wdgRejects}
                  onQuantityChange={setWdgRejects}
                  className={cn(inputClass, 'font-mono')}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-3 p-3.5 rounded-xl bg-[#FAFAFC] dark:bg-[#181A22] border border-[#EBEBF0] dark:border-[#262833]">
              <div>
                <label htmlFor="wdg-plan-cu" className="block text-[11px] text-[#71717A] mb-1">
                  Planned Copper (kg)
                </label>
                <QuantityInput
                  id="wdg-plan-cu"
                  step="0.1"
                  value={wdgPlannedCopperKg}
                  onQuantityChange={setWdgPlannedCopperKg}
                  className={cn(inputClass, 'font-mono')}
                />
              </div>
              <div>
                <label htmlFor="wdg-act-cu" className="block text-[11px] text-[#71717A] mb-1">
                  Actual Copper (kg)
                </label>
                <QuantityInput
                  id="wdg-act-cu"
                  step="0.1"
                  value={wdgActualCopperKg}
                  onQuantityChange={setWdgActualCopperKg}
                  className={cn(inputClass, 'font-mono font-semibold')}
                />
              </div>
              <div>
                <div className="text-[11px] text-[#71717A] mb-1">Copper Variance</div>
                <div
                  className={cn(
                    'px-3 py-2 rounded-xl text-xs font-mono font-semibold tabular-nums',
                    copperVariance > 2
                      ? 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)]'
                      : 'bg-white dark:bg-[#14151A] text-[#52525B] dark:text-[#D4D4DC] border border-[#EBEBF0] dark:border-[#262833]'
                  )}
                >
                  {copperVariance >= 0 ? `+${copperVariance}` : copperVariance} kg
                </div>
              </div>
            </div>

            <ScrapEditor items={data.items} entries={wdgScrap} onChange={setWdgScrap} />

            <ProductionStockChecklist lines={wdgConsumptionLines} availableItems={availableItems} />
          </Card>

          {/* Right: Live Posting Preview (Stock Out + Stock In + Unit Cost + State Actions) */}
          <Card className="min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-5">
            <div>
              <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
                Posting Preview
              </h2>
              <p className="text-xs text-[#71717A] mt-0.5">
                Check the stock changes and cost before you save.
              </p>
            </div>

            {/* Leaving Stock */}
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-semibold text-[var(--erp-danger)] flex items-center gap-1">
                <ArrowUpRight className="w-3.5 h-3.5" />
                Leaving Raw Material Store
              </div>
              <div className="rounded-xl border border-[#EBEBF0] dark:border-[#262833] divide-y divide-[#F0F0F4] dark:divide-[#20222C] text-xs">
                {wdgConsumptionLines.map((l) => (
                  <div key={l.itemId} className="px-3.5 py-2 flex justify-between tabular-nums">
                    <span className="text-[#52525B] dark:text-[#A1A1AA]">
                      {itemsById[l.itemId]?.sku}
                    </span>
                    <span className="font-mono font-semibold text-[var(--erp-danger)]">
                      −{l.actualQty} {l.unit}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Entering Stock */}
            <div className="space-y-1.5">
              <div className="text-[11.5px] font-semibold text-[var(--erp-success)] flex items-center gap-1">
                <ArrowDownLeft className="w-3.5 h-3.5" />
                Entering Subassembly &amp; Scrap Store
              </div>
              <div className="rounded-xl border border-[#EBEBF0] dark:border-[#262833] divide-y divide-[#F0F0F4] dark:divide-[#20222C] text-xs">
                <div className="px-3.5 py-2 flex justify-between tabular-nums">
                  <span className="font-medium text-[#111114] dark:text-white">
                    SA-MTR-56 · Wound Motor 56&quot;
                  </span>
                  <span className="font-mono font-semibold text-[var(--erp-success)]">
                    +{wdgGoodMotors} unit
                  </span>
                </div>
                {wdgScrap.filter(line => line.itemId && line.quantity > 0).map(line => (
                  <div key={line.itemId} className="px-3.5 py-2 flex justify-between tabular-nums">
                    <span className="text-[#52525B] dark:text-[#A1A1AA]">
                      {itemsById[line.itemId]?.name}
                    </span>
                    <span className="font-mono font-semibold text-[var(--erp-success)]">
                      +{formatQty(line.quantity, itemsById[line.itemId]?.baseUnit ?? 'kg')}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Cost Build-up */}
            <div className="p-3.5 rounded-xl bg-[#FAFAFC] dark:bg-[#181A22] border border-[#EBEBF0] dark:border-[#262833] space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between">
                <span className="text-[#71717A]">Direct Material Consumed</span>
                <span className="font-mono">{formatPKR(wdgCosting.materialCost)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">
                  Direct Winding Theka ({wdgGoodMotors} × PKR {wdgPieceRate})
                </span>
                <span className="font-mono text-[var(--accent-ink)] font-medium">
                  +{formatPKR(wdgCosting.directLaborCost)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#71717A]">Less: Recoverable Scrap Credit</span>
                <span className="font-mono text-[var(--erp-success)]">−{formatPKR(wdgCosting.scrapCredit)}</span>
              </div>
              <div className="pt-2 mt-1 border-t border-[#E6E6EC] dark:border-[#2A2D3A] flex justify-between font-semibold text-sm">
                <span>Wound Motor Unit Cost</span>
                <span className="font-mono text-[#111114] dark:text-white">
                  {formatPKR(wdgCosting.unitOutputCost)}
                </span>
              </div>
            </div>

            {hasShortage && (
              <div className="flex items-start gap-2 rounded-xl bg-[var(--erp-danger-soft)] p-3 text-xs text-[var(--erp-danger)]">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Some materials are short. Check the highlighted rows before posting.
                </span>
              </div>
            )}

            {notesField}
            {correctionField}
          </Card>
        </div>
      </Modal>
    );
  }

  const hasShortage = asmConsumptionLines.some(
    (l) => l.actualQty + l.extraRejectedQty - (availableItems[l.itemId]?.onHand ?? 0) > 0.000001
  );

  return (
    <Modal open onClose={onClose} expandable compact maxWidth="max-w-7xl"
      title={editing ? 'Edit fan assembly batch' : 'Record fan assembly'}
      subtitle="Review components, recovered scrap and finished fan output before posting." headerActions={batchReference} footer={footer}>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <Card className="min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
              Assembly Run Configuration
            </h2>
            {!editing && <button
              type="button"
              onClick={() => {
                changeAssemblyModel('item-fan-56d');
                setAsmCrewId('crew-imran');
                setAsmGoodFans(95);
                setAsmRejectFans(1);
                setAsmExtraCapReject(1);
                setAsmScrap([]);
              }}
              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
            >
              Use sample batch
            </button>}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="asm-model" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Fan Model
              </label>
              <SearchableDropdown id="asm-model" placeholder="Choose a fan model" value={asmModelId}
                onChange={changeAssemblyModel}
                options={data.items.filter(item => item.role === 'finished_good').map(item => ({ value: item.id, label: item.name, detail: item.sku }))} />
            </div>
            <div>
              <label htmlFor="asm-bom" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Recipe version
              </label>
              <SearchableDropdown id="asm-bom" placeholder="Choose a recipe revision" value={asmBomId}
                onChange={setAsmBomId}
                options={assemblyRecipes.map(bom => ({ value: bom.id, label: bom.code, detail: bom.revision + ' · ' + bom.status }))} />
            </div>
          </div>

          {!assemblyRecipes.length && <p className="text-sm text-[var(--erp-danger)]">
            This fan model needs an active assembly recipe before a batch can be recorded.
          </p>}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
            <div className="sm:col-span-2">
              <label htmlFor="asm-crew" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Assembly Crew
              </label>
              <SearchableDropdown id="asm-crew" placeholder="Choose an assembly crew" value={asmCrewId}
                onChange={setAsmCrewId}
                options={assemblyCrews.map(crew => ({ value: crew.id, label: crew.name }))} />
            </div>
            <div>
              <label htmlFor="asm-good" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Good Output (Fans)
              </label>
              <QuantityInput
                id="asm-good"
                value={asmGoodFans}
                onQuantityChange={setAsmGoodFans}
                className={cn(inputClass, 'font-mono font-semibold')}
              />
            </div>
            <label className="space-y-1">
              <span className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">Rejected fans</span>
              <QuantityInput min={0} value={asmRejectFans} className={cn(inputClass, 'font-mono')}
                onQuantityChange={setAsmRejectFans} />
            </label>
            <div>
              <label htmlFor="asm-extra-cap" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Extra Rejected Caps
              </label>
              <QuantityInput
                id="asm-extra-cap"
                min={0}
                value={asmExtraCapReject}
                onQuantityChange={setAsmExtraCapReject}
                className={cn(inputClass, 'font-mono')}
              />
            </div>
          </div>

          <ScrapEditor items={data.items} entries={asmScrap} onChange={setAsmScrap} />

          <ProductionStockChecklist lines={asmConsumptionLines} availableItems={availableItems} />
        </Card>

        <Card className="min-w-0 space-y-4 p-4 sm:p-5 lg:col-span-5">
          <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
            Assembly Posting Preview
          </h2>

          <div className="rounded-xl border border-[#EBEBF0] dark:border-[#262833] p-3.5 space-y-2 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-[#71717A]">Wound Motors &amp; Parts Out</span>
              <span className="font-mono font-semibold text-[var(--erp-danger)]">
                −{asmConsumptionLines.length} SKUs ({formatPKR(asmCosting.materialCost)})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#71717A]">
                Direct Assembly Theka ({asmGoodFans} × PKR {asmPieceRate})
              </span>
              <span className="font-mono font-semibold text-[var(--accent-ink)]">
                +{formatPKR(asmCosting.directLaborCost)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#EBEBF0] dark:border-[#242630]">
              <span className="font-semibold text-[var(--erp-success)]">
                Finished Fans Entering Store
              </span>
              <span className="font-mono font-semibold text-[var(--erp-success)]">
                +{asmGoodFans} units
              </span>
            </div>
            {asmScrap.length > 0 && <div className="flex justify-between">
              <span className="text-[#71717A]">Less: Recoverable Scrap Credit</span>
              <span className="font-mono text-[var(--erp-success)]">−{formatPKR(asmCosting.scrapCredit)}</span>
            </div>}
            <div className="flex justify-between text-sm font-semibold pt-1">
              <span>Finished Fan Unit Cost</span>
              <span className="font-mono">{formatPKR(asmCosting.unitOutputCost)}</span>
            </div>
          </div>

          {hasShortage && (
            <div className="flex items-start gap-2 rounded-xl bg-[var(--erp-danger-soft)] p-3 text-xs text-[var(--erp-danger)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>Some components are short. Check the highlighted rows before posting.</span>
            </div>
          )}

          {notesField}
          {correctionField}
        </Card>
      </div>
    </Modal>
  );
}

export function ProductionView() {
  const { route } = useErp();
  return <ProductionRegister key={route.subpage} />;
}

function ProductionRegister() {
  const { data, route, role, navigate, transitionProductionStatus } = useErp();
  const perms = getRolePermissions(role);
  const stage = route.subpage === 'motor_winding' ? 'winding' : route.subpage === 'fan_assembly' ? 'assembly' : undefined;
  const stageTitle = stage === 'winding' ? 'Motor winding' : 'Fan assembly';
  const stageUnit = stage === 'winding' ? 'motors' : 'fans';
  const itemsById = useMemo(() => Object.fromEntries(data.items.map(item => [item.id, item])), [data.items]);
  const [runFilter, setRunFilter] = useState(route.filter ?? 'all');
  const [entry, setEntry] = useState<{ stage: ProductionRun['stage']; editing?: ProductionRun } | null>(() => {
    const run = stage && data.productionRuns.find(batch => batch.id === route.selectedId && batch.stage === stage);
    return run && (canEditProduction(run) || (run.status === 'posted' && perms.canApproveProduction))
      ? { stage: run.stage, editing: run } : null;
  });
  const [notesEntry, setNotesEntry] = useState<{ run: ProductionRun; limitation?: string } | null>(null);

  function openBatchEditor(run: ProductionRun) {
    if (run.status === 'reversed' || (run.status === 'posted' && !perms.canApproveProduction)) {
      setNotesEntry({ run, limitation: run.status === 'reversed' ? 'The batch has been reversed. You can still update its notes.' : 'You can update the notes. A production approver can correct quantities.' });
      return;
    }
    if (run.status === 'posted') {
      try {
        productionCorrectionBase(data, run);
      } catch (error) {
        setNotesEntry({ run, limitation: error instanceof Error ? error.message + ' You can still update the batch notes.' : undefined });
        return;
      }
    }
    setEntry({ stage: run.stage, editing: run });
  }

  function editAction(run: ProductionRun) {
    if (!canEditProduction(run) && role === 'dispatch_clerk') return null;
    return <IconAction icon={Pencil} label={`Edit batch ${run.batchNumber}`} hint="Edit batch"
      className="text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]"
      iconClassName="motion-safe:transition-transform motion-safe:group-hover:-rotate-12"
      onClick={() => openBatchEditor(run)} />;
  }

  const entryDialogs = <>
    {entry && <ProductionBatchForm stage={entry.stage} editing={entry.editing} onClose={() => setEntry(null)} />}
    {notesEntry && <EditRecordDialog collection="productionRuns" recordId={notesEntry.run.id}
      reference={notesEntry.run.batchNumber} limitation={notesEntry.limitation} onClose={() => setNotesEntry(null)} />}
  </>;

  if (route.subpage === 'quality_wastage') {
    const windingRuns = data.productionRuns.filter((r) => r.stage === 'winding');
    const totalPlannedCu = windingRuns.reduce((s, r) => s + (r.plannedCopperKg ?? 0), 0);
    const totalActualCu = windingRuns.reduce((s, r) => s + (r.actualCopperKg ?? 0), 0);
    const totalScrapCu = data.productionRuns.filter(run => run.status === 'posted')
      .flatMap(run => batchScrapLines(run, data.items))
      .filter(line => line.itemId === 'item-scrap-cu')
      .reduce((total, line) => total + line.quantity, 0);

    return (
      <div className="space-y-5">
        <PageHeader
          title="Rejects & scrap"
          subtitle="Compare expected and actual copper use, and review rejected output and recovered scrap from both stages."
        />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 tabular-nums">
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Planned Copper Issued</div>
            <div className="text-xl font-mono font-semibold mt-1">{formatQty(totalPlannedCu, 'kg')}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Actual Copper Used</div>
            <div className="text-xl font-mono font-semibold mt-1">{formatQty(totalActualCu, 'kg')}</div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Copper Weight Variance</div>
            <div className="text-xl font-mono font-semibold mt-1 text-[#B45309]">
              +{Math.round((totalActualCu - totalPlannedCu) * 100) / 100} kg
            </div>
          </Card>
          <Card className="p-4">
            <div className="text-xs text-[#71717A]">Posted copper scrap</div>
            <div className="text-xl font-mono font-semibold mt-1 text-[var(--erp-success)]">
              {formatQty(totalScrapCu, 'kg')}
            </div>
          </Card>
        </div>

        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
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
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {data.productionRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="py-3 px-5 font-mono text-xs font-semibold">{run.batchNumber}</td>
                    <td className="py-3 px-4 text-xs">
                      <span className="font-medium text-[#111114] dark:text-white">{run.crewName}</span>
                      <span className="text-[#8A8A96]"> · {run.stage}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[var(--erp-success)]">
                      {run.goodQty}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[var(--erp-danger)]">
                      {run.rejectQty}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      {batchScrapLines(run, data.items).map(line => <div key={line.itemId}>
                        {itemsById[line.itemId]?.name ?? line.itemId} · {formatQty(line.quantity, line.unit)}
                      </div>)}
                      {!batchScrapLines(run, data.items).length && '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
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
  const runs = stage ? data.productionRuns.filter(run => run.stage === stage) : data.productionRuns;
  const postedRuns = runs.filter(run => run.status === 'posted');
  const focusedRun = !stage && route.selectedId;
  const filteredRuns = runs.filter(run => focusedRun
    ? run.id === focusedRun
    : runFilter === 'all' || run.status === runFilter);
  const summaries = [
    { label: 'Recorded batches', value: runs.length, detail: 'All batch statuses', icon: ClipboardList },
    { label: 'Awaiting approval', value: runs.filter(run => run.status === 'pending_approval').length, detail: 'Submitted batches', icon: Factory },
    { label: `Accepted ${stageUnit}`, value: postedRuns.reduce((total, run) => total + run.goodQty, 0), detail: 'From posted batches', icon: CheckCircle2 },
    { label: `Rejected ${stageUnit}`, value: postedRuns.reduce((total, run) => total + run.rejectQty, 0), detail: 'From posted batches', icon: AlertTriangle },
  ];
  const recordButton = (selectedStage: ProductionRun['stage'], primary: boolean) => (
    <button type="button" onClick={() => setEntry({ stage: selectedStage })}
      className={primary ? primaryBtnClass : secondaryBtnClass}>
      <Plus className="size-4" />
      {selectedStage === 'winding' ? 'Record motor winding' : 'Record fan assembly'}
    </button>
  );

  return (
    <div className="space-y-5">
      <PageHeader title={stage ? stageTitle : 'Production batches'}
        subtitle={stage === 'winding' ? 'Track wound motors, material use and winding batches.'
          : stage === 'assembly' ? 'Track finished fans, component use and assembly batches.'
            : 'Find winding and assembly batches, including those waiting for approval.'}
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
      ) : <PageTabs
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
      />}

      <Card className="overflow-hidden">
        {filteredRuns.length === 0 ? (
          <EmptyState
            title={runs.length ? "No batches with this status" : "No batches recorded"}
            description={runs.length ? "Choose another status to see more batches." : "Record a batch to start tracking production output."}
            actionLabel={runs.length ? undefined : stage === 'assembly' ? 'Record fan assembly' : 'Record motor winding'}
            onAction={runs.length ? undefined : () => setEntry({ stage: stage ?? 'winding' })}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">Batch #</th>
                  <th className="py-3 px-4 font-medium">{stage ? 'Output' : 'Stage & Output'}</th>
                  <th className="py-3 px-4 font-medium">Crew</th>
                  <th className="py-3 px-3 font-medium text-right">Accepted / rejected</th>
                  <th className="py-3 px-4 font-medium text-right">Piecework pay</th>
                  <th className="py-3 px-4 font-medium text-right">Unit Cost</th>
                  <th className="py-3 px-4 font-medium">State</th>
                  <th className="py-3 px-5 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {filteredRuns.map((run) => {
                  const out = itemsById[run.outputItemId];
                  return (
                    <tr key={run.id}>
                      <td className="py-3 px-5">
                        <div className="whitespace-nowrap font-mono text-xs font-semibold text-[#111114] dark:text-white">
                          {run.batchNumber}
                        </div>
                        <div className="text-[11px] text-[#8A8A96]">{run.date}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-[#111114] dark:text-white text-xs">
                          {out?.name ?? run.outputItemId}
                        </div>
                        {!stage && <div className="text-[11px] text-[#8A8A96]">
                          {run.stage === 'winding' ? 'Motor winding' : 'Fan assembly'}
                        </div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                        {run.crewName}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                        <span className="font-semibold text-[var(--erp-success)]">{run.goodQty}</span>
                        <span className="text-[#8A8A96]"> / </span>
                        <span className="text-[var(--erp-danger)]">{run.rejectQty}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        {perms.canViewPayrollTotals ? formatPKR(run.directLaborCost) : 'Restricted'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold">
                        {perms.canViewUnitCosts ? formatPKR(run.unitOutputCost) : '—'}
                      </td>
                      <td className="py-3 px-4">
                        <StatusLabel status={run.status} />
                      </td>
                      <td className="whitespace-nowrap px-5 py-3 text-right align-top">
                        <div className="flex items-center justify-end gap-2">
                          {run.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => transitionProductionStatus(run.id, 'pending_approval')}
                              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                            >
                              Send for approval
                            </button>
                          )}
                          {run.status === 'pending_approval' && (
                            <button
                              type="button"
                              disabled={!perms.canApproveProduction}
                              onClick={() => transitionProductionStatus(run.id, 'posted')}
                              className="text-xs font-semibold text-[var(--erp-success)] hover:underline cursor-pointer disabled:opacity-40"
                            >
                              Approve &amp; Post
                            </button>
                          )}
                          {run.status === 'posted' && perms.canApproveProduction && (
                            <button
                              type="button"
                              onClick={() => transitionProductionStatus(run.id, 'reversed')}
                              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--erp-danger)] hover:underline cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Reverse
                            </button>
                          )}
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
