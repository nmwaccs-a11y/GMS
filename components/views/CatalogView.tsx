'use client';

import { EditRegisterButton } from './EditRegisterButton';

import { SearchableDropdown } from '@/components/ui/SearchableDropdown';

import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Copy,
  Layers,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import {
  explodeBomForBatch,
  formatPKR,
  formatQty,
  getRolePermissions,
} from '@/lib/erp-engine';
import type { BaseUnit, CatalogItem, ConsumptionMode, ItemRole, ItemStatus } from '@/lib/erp-types';
import {
  Card,
  EmptyState,
  FieldError,
  Modal,
  PageHeader,
  PageTabs,
  StatusLabel,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';

const ROLE_LABELS: Record<ItemRole, string> = {
  raw_material: 'Raw Material',
  subassembly: 'Subassembly (Wound Motor)',
  finished_good: 'Finished Good',
  recoverable_scrap: 'Recoverable Scrap',
};

const CONSUMPTION_LABELS: Record<ConsumptionMode, string> = {
  measured_weight: 'Measured Weight (kg)',
  actual_issue: 'Enter the actual quantity used',
  auto_backflush: 'Use the recipe quantity automatically',
};

export function CatalogView() {
  const {
    data,
    route,
    navigate,
    role,
    createItem,
    addBomComponent,
    removeBomComponent,
    copyBomRevision,
    activateBomRevision,
  } = useErp();

  const perms = getRolePermissions(role);

  // Items state
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const selectedItemId = route.selectedId;
  const [detailTab, setDetailTab] = useState<'overview' | 'movements' | 'where_used'>('overview');
  const [createOpen, setCreateOpen] = useState(false);

  // Create Item Form
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [itemRole, setItemRole] = useState<ItemRole>('raw_material');
  const [category, setCategory] = useState('Copper & Winding');
  const [baseUnit, setBaseUnit] = useState<BaseUnit>('kg');
  const [status, setStatus] = useState<ItemStatus>('active');
  const [reorderLevel, setReorderLevel] = useState('');
  const [initialCost, setInitialCost] = useState('');
  const [specNote, setSpecNote] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // BOM state
  const [selectedBomId, setSelectedBomId] = useState<string>(data.boms[0]?.id ?? '');
  const [bomSearch, setBomSearch] = useState('');
  const [batchSize, setBatchSize] = useState<number>(100);
  const [addCompOpen, setAddCompOpen] = useState(false);
  const [newCompItemId, setNewCompItemId] = useState<string>(data.items[0]?.id ?? '');
  const [newCompQty, setNewCompQty] = useState('0.48');
  const [newCompMode, setNewCompMode] = useState<ConsumptionMode>('measured_weight');
  const [newCompAllowance, setNewCompAllowance] = useState('0');
  const [bomErrors, setBomErrors] = useState<Record<string, string>>({});

  const itemsById = useMemo(
    () => Object.fromEntries(data.items.map((i) => [i.id, i])),
    [data.items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (roleFilter !== 'all' && item.role !== roleFilter) return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [data.items, roleFilter, search]);

  const activeItem: CatalogItem | null = useMemo(
    () => (selectedItemId ? itemsById[selectedItemId] ?? null : null),
    [itemsById, selectedItemId]
  );

  const activeBom = useMemo(
    () => data.boms.find((b) => b.id === selectedBomId) ?? data.boms[0],
    [data.boms, selectedBomId]
  );

  const bomExplosion = useMemo(() => {
    if (!activeBom) return null;
    return explodeBomForBatch(activeBom, batchSize, itemsById);
  }, [activeBom, batchSize, itemsById]);

  const fillCopperWalkthrough = () => {
    setSku('RM-CU-24G');
    setName('Enamelled Copper Wire 24 SWG (Grade-A)');
    setItemRole('raw_material');
    setCategory('Copper & Winding');
    setBaseUnit('kg');
    setStatus('active');
    setReorderLevel('150');
    setInitialCost('3250');
    setSpecNote('99.9% electrolytic pure copper for 56" Deluxe winding');
    setFormErrors({});
  };

  const handleCreateItemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!sku.trim()) errs.sku = 'Enter an item code, such as RM-CU-24G.';
    if (data.items.some((i) => i.sku.toLowerCase() === sku.trim().toLowerCase())) {
      errs.sku = 'This item code is already in use.';
    }
    if (!name.trim()) errs.name = 'Enter a name for the item.';
    if (Number(reorderLevel) < 0 || Number.isNaN(Number(reorderLevel))) {
      errs.reorderLevel = 'Enter a reorder level of zero or more.';
    }
    if (Number(initialCost) < 0 || Number.isNaN(Number(initialCost))) {
      errs.initialCost = 'Enter a starting cost of zero or more.';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    const created = createItem({
      sku,
      name,
      role: itemRole,
      category,
      baseUnit,
      status,
      reorderLevel: Number(reorderLevel),
      weightedAvgCost: Number(initialCost),
      specNote,
    });
    setCreateOpen(false);
    setDetailTab('overview');
    navigate('catalog', 'items', { selectedId: created.id });
    setSku('');
    setName('');
    setSpecNote('');
    setReorderLevel('');
    setInitialCost('');
    setFormErrors({});
  };

  const handleAddBomComponent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBom) return;
    const errs: Record<string, string> = {};
    const comp = itemsById[newCompItemId];
    if (!comp) errs.comp = 'Select a component item.';
    if (!newCompQty || Number(newCompQty) <= 0) errs.qty = 'Quantity per parent must be greater than 0.';
    if (Object.keys(errs).length > 0) {
      setBomErrors(errs);
      return;
    }
    addBomComponent(activeBom.id, {
      componentItemId: comp.id,
      qtyPerParent: Number(newCompQty),
      unit: comp.baseUnit,
      consumptionMode: newCompMode,
      allowancePct: Number(newCompAllowance) || 0,
    });
    setAddCompOpen(false);
    setBomErrors({});
  };

  // =========================================================================
  // SUBPAGE 2: UNITS & CATEGORIES
  // =========================================================================
  if (route.subpage === 'units_categories') {
    const units: { code: BaseUnit; label: string; usage: string; precision: string }[] = [
      { code: 'kg', label: 'Kilograms (kg)', usage: 'Copper wire, insulating varnish bulk, recoverable scrap', precision: '0.01 kg (Weighbridge)' },
      { code: 'pcs', label: 'Pieces (pcs)', usage: 'Stator cores, capacitors, master cartons, bearings', precision: 'Whole number' },
      { code: 'unit', label: 'Units (unit)', usage: 'Wound motors (subassemblies) & finished ceiling fans', precision: 'Whole number' },
      { code: 'set', label: 'Sets (set)', usage: '3-blade aluminum sets, canopy & downrod kits, insulation kits', precision: 'Whole number' },
    ];
    const categories = Array.from(new Set(data.items.map((i) => i.category))).map((cat) => ({
      name: cat,
      count: data.items.filter((i) => i.category === cat).length,
      value: data.items
        .filter((i) => i.category === cat)
        .reduce((s, i) => s + i.onHand * i.weightedAvgCost, 0),
    }));

    return (
      <div className="space-y-5">
        <PageHeader
          title="Units & Categories"
          subtitle="See the units and categories available when you create an item."
          actions={
            <button
              type="button"
              onClick={() => navigate('catalog', 'items')}
              className={secondaryBtnClass}
            >
              Back to Item Catalog
            </button>
          }
        />

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EBEBF0] dark:border-[#242630]">
              <h2 className="text-sm font-semibold text-[#111114] dark:text-white">
                Base Measurement Units
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Unit</th>
                    <th className="py-2.5 px-4 font-medium">Precision</th>
                    <th className="py-2.5 px-5 font-medium">Factory Usage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                  {units.map((u) => (
                    <tr key={u.code}>
                      <td className="py-3 px-5 font-mono font-semibold text-[#111114] dark:text-white">
                        {u.label}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#71717A]">{u.precision}</td>
                      <td className="py-3 px-5 text-xs text-[#52525B] dark:text-[#A1A1AA]">{u.usage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EBEBF0] dark:border-[#242630]">
              <h2 className="text-sm font-semibold text-[#111114] dark:text-white">
                Item Categories ({categories.length})
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                  <tr>
                    <th className="py-2.5 px-5 font-medium">Category</th>
                    <th className="py-2.5 px-4 font-medium text-right">SKUs</th>
                    <th className="py-2.5 px-5 font-medium text-right">Stock Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                  {categories.map((c) => (
                    <tr key={c.name}>
                      <td className="py-3 px-5 font-medium text-[#111114] dark:text-white">{c.name}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#52525B] dark:text-[#A1A1AA]">
                        {c.count}
                      </td>
                      <td className="py-3 px-5 text-right font-mono tabular-nums text-[#111114] dark:text-white whitespace-nowrap">
                        {perms.canViewUnitCosts ? formatPKR(c.value) : 'Restricted'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE 3: BILLS OF MATERIALS CONTROL PANEL (2-LEVEL HIERARCHY)
  // =========================================================================
  if (route.subpage === 'boms') {
    const filteredBoms = data.boms.filter((b) => {
      const parent = itemsById[b.parentItemId];
      const q = bomSearch.trim().toLowerCase();
      if (!q) return true;
      return (
        b.code.toLowerCase().includes(q) ||
        parent?.name.toLowerCase().includes(q) ||
        parent?.sku.toLowerCase().includes(q)
      );
    });

    const parentItem = activeBom ? itemsById[activeBom.parentItemId] : null;
    const copper24Item = data.items.find((i) => i.sku === 'RM-CU-24G');

    return (
      <div className="space-y-5">
        <PageHeader
          title="Product recipes"
          subtitle="Choose a motor or fan to see and edit the parts used to make it. Each recipe is a bill of materials (BOM)."
          actions={
            <>
              <button
                type="button"
                onClick={() => {
                  if (activeBom) {
                    const copied = copyBomRevision(activeBom.id);
                    if (copied) setSelectedBomId(copied.id);
                  }
                }}
                className={secondaryBtnClass}
              >
                <Copy className="w-4 h-4" />
                <span>Copy as draft</span>
              </button>
              {activeBom && activeBom.status !== 'active' && (
                <button
                  type="button"
                  onClick={() => activateBomRevision(activeBom.id)}
                  className={secondaryBtnClass}
                >
                  <CheckCircle2 className="w-4 h-4 text-[var(--erp-success)]" />
                  <span>Use this version</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  if (copper24Item) setNewCompItemId(copper24Item.id);
                  else if (data.items[0]) setNewCompItemId(data.items[0].id);
                  setAddCompOpen(true);
                }}
                className={primaryBtnClass}
              >
                <Plus className="w-4 h-4" />
                <span>Add part</span>
              </button>
            </>
          }
        />

        {/* Visual Two-Level Recipe Flow Banner */}
        <Card className="p-4 bg-[#FAFAFC] dark:bg-[#171922]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#1D1F2A] border border-[#EBEBF0] dark:border-[#2A2D3A]">
                <span className="font-semibold text-[var(--accent-ink)]">1. Wind the motor</span>
                <div className="text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                  Copper Wire (kg) + Stator Core + Insulation → <strong>SA-MTR-56 Wound Motor</strong>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-[#8A8A96] shrink-0" />
              <div className="px-3 py-2 rounded-xl bg-white dark:bg-[#1D1F2A] border border-[#EBEBF0] dark:border-[#2A2D3A]">
                <span className="font-semibold text-[#111114] dark:text-white">2. Assemble the fan</span>
                <div className="text-[#52525B] dark:text-[#A1A1AA] mt-0.5">
                  Wound Motor + Blades + Capacitor + Canopy + Box → <strong>FG-FAN-56D Finished Fan</strong>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigate('purchasing', 'goods_receipts')}
              className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer whitespace-nowrap"
            >
              Receive copper wire
            </button>
          </div>
        </Card>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: BOM Model & Revision Selector */}
          <Card className="xl:col-span-4 p-4 space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#8A8A96] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search product recipes"
                placeholder="Search motor or fan recipes"
                value={bomSearch}
                onChange={(e) => setBomSearch(e.target.value)}
                className={cn(inputClass, 'pl-9')}
              />
            </div>

            <div className="space-y-2">
              {filteredBoms.map((b) => {
                const p = itemsById[b.parentItemId];
                const isSelected = activeBom?.id === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBomId(b.id)}
                    className={cn(
                      'w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer',
                      isSelected
                        ? 'bg-[#111114] dark:bg-white text-white dark:text-[#111114] border-[#111114] dark:border-white'
                        : 'bg-white dark:bg-[#181A22] border-[#EBEBF0] dark:border-[#262833] hover:border-[var(--accent-focus)]/50'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold">
                        {b.code} · {b.revision}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-medium',
                          isSelected
                            ? 'opacity-80'
                            : b.status === 'active'
                              ? 'text-[var(--erp-success)]'
                              : 'text-[#8A8A96]'
                        )}
                      >
                        {b.level === 1 ? 'L1 Winding' : 'L2 Assembly'} · {b.status}
                      </span>
                    </div>
                    <div className="text-[13px] font-semibold mt-1 truncate">
                      {p?.name ?? b.parentItemId}
                    </div>
                    <div className={cn('text-[11px] mt-0.5', isSelected ? 'opacity-75' : 'text-[#8A8A96]')}>
                      {b.lines.length} components · Effective {b.effectiveDate}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Right: Active BOM Components & Batch-Size Preview */}
          <div className="xl:col-span-8 space-y-4">
            {activeBom && bomExplosion ? (
              <>
                <Card className="overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#EBEBF0] dark:border-[#242630] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2.5">
                        <h2 className="text-[15px] font-semibold text-[#111114] dark:text-white">
                          {activeBom.code} ({activeBom.revision}) — {parentItem?.name}
                        </h2>
                        <StatusLabel status={activeBom.status} />
                      </div>
                      <p className="text-xs text-[#71717A] mt-0.5">{activeBom.notes}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label htmlFor="bom-batch-size" className="text-xs font-medium text-[#52525B] dark:text-[#A1A1AA]">
                        Units to make
                      </label>
                      <input
                        id="bom-batch-size"
                        type="number"
                        min={1}
                        max={2000}
                        value={batchSize}
                        onChange={(e) => setBatchSize(Math.max(1, Number(e.target.value) || 1))}
                        className="w-24 rounded-xl bg-[#F4F4F6] dark:bg-[#1D1F28] border border-[#E4E4E9] dark:border-[#2C2F3C] px-2.5 py-1.5 text-xs font-mono font-semibold text-right tabular-nums"
                      />
                    </div>
                  </div>

                  <EditRegisterButton className="border-b border-[var(--erp-card-border)] px-4 py-2.5" label="Edit recipe details" choices={[{ collection: 'boms', id: activeBom.id, label: activeBom.code + ' ' + activeBom.revision }]} />
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[13px]">
                      <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                        <tr>
                          <th className="py-2.5 px-5 font-medium">Component</th>
                          <th className="py-2.5 px-3 font-medium whitespace-nowrap">Recording Mode</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Per Unit</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Req ({batchSize})</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">On Hand</th>
                          <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Est. Cost</th>
                          <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                        {bomExplosion.rows.map((row) => (
                          <tr key={row.lineId} className="hover:bg-[#FAFAFC] dark:hover:bg-[#181A22]">
                            <td className="py-3 px-5">
                              <div className="font-mono text-xs font-semibold text-[#111114] dark:text-white whitespace-nowrap">
                                {row.sku}
                              </div>
                              <div className="text-xs text-[#71717A]">{row.name}</div>
                            </td>
                            <td className="py-3 px-3 text-xs text-[#52525B] dark:text-[#A1A1AA] whitespace-nowrap">
                              {CONSUMPTION_LABELS[row.consumptionMode as ConsumptionMode] ?? row.consumptionMode}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                              {row.qtyPerParent} {row.unit}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-xs text-[#111114] dark:text-white whitespace-nowrap">
                              {row.requiredQty} {row.unit}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                              <span
                                className={
                                  row.shortageQty > 0
                                    ? 'text-[var(--erp-danger)] font-semibold'
                                    : 'text-[var(--erp-success)]'
                                }
                              >
                                {row.onHand} {row.unit}
                              </span>
                              {row.shortageQty > 0 && (
                                <div className="text-[11px] text-[var(--erp-danger)] flex items-center justify-end gap-1 mt-0.5 whitespace-nowrap">
                                  <AlertTriangle className="w-3 h-3" />
                                  Short {row.shortageQty}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#111114] dark:text-white whitespace-nowrap">
                              {perms.canViewUnitCosts ? formatPKR(row.estimatedCost) : '—'}
                            </td>
                            <td className="py-3 px-4 text-right">
                              <button
                                type="button"
                                aria-label={`Remove ${row.sku} from the recipe`}
                                onClick={() => removeBomComponent(activeBom.id, row.lineId)}
                                className="text-[#8A8A96] hover:text-[var(--erp-danger)] p-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Batch-Size Cost & Availability Footer */}
                  <div className="px-5 py-4 bg-[#FAFAFC] dark:bg-[#171922] border-t border-[#EBEBF0] dark:border-[#242630] flex flex-wrap items-center justify-between gap-4">
                    <div className="text-xs">
                      {bomExplosion.hasShortage ? (
                        <span className="flex items-center gap-1.5 font-medium text-[var(--erp-danger)]">
                          <AlertTriangle className="w-4 h-4" />
                          Material shortage detected for a {batchSize}-unit batch. Receive stock before posting.
                        </span>
                      ) : (
                        <span className="text-[var(--erp-success)] font-medium flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          All components available for a {batchSize}-unit production run.
                        </span>
                      )}
                    </div>
                    {perms.canViewUnitCosts && (
                      <div className="flex items-center gap-6 text-right tabular-nums">
                        <div>
                          <div className="text-[11px] text-[#71717A]">Est. Unit Material Cost</div>
                          <div className="text-sm font-mono font-semibold text-[#111114] dark:text-white">
                            {formatPKR(bomExplosion.unitMaterialCost)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-[#71717A]">Total Batch ({batchSize} units)</div>
                          <div className="text-sm font-mono font-semibold text-[var(--accent-ink)]">
                            {formatPKR(bomExplosion.totalMaterialCost)}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </Card>
              </>
            ) : (
              <Card>
                <EmptyState title="Choose a recipe" description="Select a motor or fan recipe from the list." />
              </Card>
            )}
          </div>
        </div>

        {/* Add part Modal */}
        <Modal
          open={addCompOpen}
          onClose={() => setAddCompOpen(false)}
          title="Add a part to the recipe"
          subtitle={`Recipe ${activeBom?.code} (${activeBom?.revision})`}
        >
          <form onSubmit={handleAddBomComponent} className="space-y-4">
            <div>
              <label htmlFor="bom-comp-select" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5">
                Part to add
              </label>
              <SearchableDropdown id="bom-comp-select" placeholder="Choose an item" value={newCompItemId}
                onChange={setNewCompItemId}
                options={data.items.filter(item => item.id !== activeBom?.parentItemId).map(item => ({ value: item.id, label: item.name, detail: item.sku + ' · ' + item.baseUnit }))} />
              <FieldError message={bomErrors.comp} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="bom-comp-qty" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5">
                  Quantity per motor or fan
                </label>
                <input
                  id="bom-comp-qty"
                  type="number"
                  step="0.01"
                  value={newCompQty}
                  onChange={(e) => setNewCompQty(e.target.value)}
                  className={inputClass}
                />
                <FieldError message={bomErrors.qty} />
              </div>
              <div>
                <label htmlFor="bom-comp-allow" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5">
                  Wastage Allowance (%)
                </label>
                <input
                  id="bom-comp-allow"
                  type="number"
                  step="0.5"
                  min="0"
                  value={newCompAllowance}
                  onChange={(e) => setNewCompAllowance(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label htmlFor="bom-comp-mode" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1.5">
                How to record usage
              </label>
              <SearchableDropdown id="bom-comp-mode" placeholder="Choose how to record consumption" value={newCompMode}
                onChange={value => setNewCompMode(value as ConsumptionMode)}
                options={[
                  { value: 'measured_weight', label: 'Enter weight in kg' },
                  { value: 'actual_issue', label: 'Enter the actual quantity used' },
                  { value: 'auto_backflush', label: 'Use the recipe quantity automatically' },
                ]} />
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button type="button" onClick={() => setAddCompOpen(false)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button type="submit" className={primaryBtnClass}>
                Add to Recipe
              </button>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // =========================================================================
  // SUBPAGE 1 (PRIORITY): ITEM CATALOG + ITEM DETAIL (Overview / Stock Movements / Where Used)
  // =========================================================================
  if (activeItem) {
    const itemMovements = data.stockMovements.filter((m) => m.itemId === activeItem.id);
    const whereUsedBoms = data.boms.filter((b) =>
      b.lines.some((l) => l.componentItemId === activeItem.id)
    );

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigate('catalog', 'items')}
              className={secondaryBtnClass}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Items</span>
            </button>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-[20px] font-semibold text-[#111114] dark:text-white">
                  {activeItem.name}
                </h1>
                <StatusLabel status={activeItem.status} />
              </div>
              <div className="text-xs text-[#71717A] mt-0.5 flex items-center gap-2 font-mono">
                <span>{activeItem.sku}</span>
                <span>·</span>
                <span className="font-sans">{ROLE_LABELS[activeItem.role]}</span>
                <span>·</span>
                <span className="font-sans">{activeItem.category}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => navigate('catalog', 'boms')}
              className={secondaryBtnClass}
            >
              <Layers className="w-4 h-4" />
              <span>Open product recipes</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('purchasing', 'goods_receipts')}
              className={primaryBtnClass}
            >
              Receive Stock (GRN)
            </button>
          </div>
        </div>

        {/* Item Detail Tabs: Overview, Stock Movements, Where Used */}
        <PageTabs
          active={detailTab}
          onChange={(id) => setDetailTab(id as any)}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'movements', label: 'Stock Movements', count: itemMovements.length },
            { id: 'where_used', label: 'Where Used', count: whereUsedBoms.length },
          ]}
        />

        {detailTab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">On-Hand Quantity</div>
              <div className="text-xl font-mono font-semibold mt-1 tabular-nums text-[#111114] dark:text-white">
                {formatQty(activeItem.onHand, activeItem.baseUnit)}
              </div>
              <div className="text-[11px] text-[#8A8A96] mt-1">
                Reorder Level: {formatQty(activeItem.reorderLevel, activeItem.baseUnit)}
              </div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Weighted Average Cost</div>
              <div className="text-xl font-mono font-semibold mt-1 tabular-nums text-[#111114] dark:text-white">
                {perms.canViewUnitCosts ? formatPKR(activeItem.weightedAvgCost) : 'Restricted'}
              </div>
              <div className="text-[11px] text-[#8A8A96] mt-1">Per {activeItem.baseUnit}</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Current Valuation</div>
              <div className="text-xl font-mono font-semibold mt-1 tabular-nums text-[var(--accent-ink)]">
                {perms.canViewUnitCosts
                  ? formatPKR(activeItem.onHand * activeItem.weightedAvgCost)
                  : 'Restricted'}
              </div>
              <div className="text-xs text-[#8A8A96] mt-1">Based on stock movements</div>
            </Card>
            <Card className="p-4">
              <div className="text-xs text-[#71717A]">Manufacturing Role</div>
              <div className="text-sm font-semibold mt-1.5 text-[#111114] dark:text-white">
                {ROLE_LABELS[activeItem.role]}
              </div>
              <div className="text-[11px] text-[#8A8A96] mt-1">
                {activeItem.specNote ?? 'Standard GMS catalog item'}
              </div>
            </Card>
          </div>
        )}

        {detailTab === 'movements' && (
          <Card className="overflow-hidden">
            {itemMovements.length === 0 ? (
              <EmptyState
                title="No stock movements yet"
                description="Receive copper or materials via Goods Receipts or post a production run to see live stock movement audit history."
                actionLabel="Receive Stock (GRN)"
                onAction={() => navigate('purchasing', 'goods_receipts')}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                    <tr>
                      <th className="py-2.5 px-5 font-medium">Date</th>
                      <th className="py-2.5 px-4 font-medium">Source Doc</th>
                      <th className="py-2.5 px-4 font-medium">Direction</th>
                      <th className="py-2.5 px-4 font-medium text-right">Qty</th>
                      <th className="py-2.5 px-4 font-medium text-right">Unit Cost</th>
                      <th className="py-2.5 px-5 font-medium">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                    {itemMovements.map((mv) => (
                      <tr key={mv.id}>
                        <td className="py-3 px-5 font-mono text-xs text-[#71717A]">{mv.date}</td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#111114] dark:text-white">
                          {mv.sourceRef}
                        </td>
                        <td className="py-3 px-4 text-xs font-medium">
                          <span
                            className={
                              mv.direction === 'in'
                                ? 'text-[var(--erp-success)]'
                                : 'text-[var(--erp-danger)]'
                            }
                          >
                            {mv.direction === 'in' ? '+ Stock In' : '− Stock Out'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs font-semibold whitespace-nowrap">
                          {formatQty(mv.quantity, mv.unit)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs whitespace-nowrap">
                          {perms.canViewUnitCosts ? formatPKR(mv.unitCost) : '—'}
                        </td>
                        <td className="py-3 px-5 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                          {mv.notes}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}

        {detailTab === 'where_used' && (
          <Card className="overflow-hidden">
            {whereUsedBoms.length === 0 ? (
              <EmptyState
                title="This item isn’t in any recipes yet"
                description="Add this item to a motor or fan recipe to see it here."
                actionLabel="Open product recipes"
                onAction={() => navigate('catalog', 'boms')}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                    <tr>
                      <th className="py-2.5 px-5 font-medium">Recipe code</th>
                      <th className="py-2.5 px-4 font-medium">Parent Product</th>
                      <th className="py-2.5 px-4 font-medium">Level</th>
                      <th className="py-2.5 px-4 font-medium text-right">Qty per Unit</th>
                      <th className="py-2.5 px-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                    {whereUsedBoms.map((bom) => {
                      const parent = itemsById[bom.parentItemId];
                      const line = bom.lines.find((l) => l.componentItemId === activeItem.id);
                      return (
                        <tr key={bom.id}>
                          <td className="py-3 px-5 font-mono text-xs font-semibold">
                            {bom.code} ({bom.revision})
                          </td>
                          <td className="py-3 px-4 font-medium text-[#111114] dark:text-white">
                            {parent?.name}
                          </td>
                          <td className="py-3 px-4 text-xs text-[#71717A]">
                            {bom.level === 1 ? 'Level 1 · Winding' : 'Level 2 · Assembly'}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                            {line?.qtyPerParent} {line?.unit}
                          </td>
                          <td className="py-3 px-5">
                            <StatusLabel status={bom.status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Item Catalog"
        subtitle="Add and find materials, wound motors, finished fans, and scrap."
        actions={
          <>
            <button
              type="button"
              onClick={() => navigate('catalog', 'boms')}
              className={secondaryBtnClass}
            >
              <Layers className="w-4 h-4" />
              <span>Bills of Materials</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className={primaryBtnClass}
            >
              <Plus className="w-4 h-4" />
              <span>Create Item</span>
            </button>
          </>
        }
      />

      {/* Filter Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageTabs
          active={roleFilter}
          onChange={setRoleFilter}
          tabs={[
            { id: 'all', label: 'All Items', count: data.items.length },
            {
              id: 'raw_material',
              label: 'Raw Materials',
              count: data.items.filter((i) => i.role === 'raw_material').length,
            },
            {
              id: 'subassembly',
              label: 'Wound Motors',
              count: data.items.filter((i) => i.role === 'subassembly').length,
            },
            {
              id: 'finished_good',
              label: 'Finished Fans',
              count: data.items.filter((i) => i.role === 'finished_good').length,
            },
            {
              id: 'recoverable_scrap',
              label: 'Scrap',
              count: data.items.filter((i) => i.role === 'recoverable_scrap').length,
            },
          ]}
        />

        <div className="relative w-64">
          <Search className="w-4 h-4 text-[#8A8A96] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Filter catalog items"
            placeholder="Search item name, code, or category"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={cn(inputClass, 'pl-9')}
          />
        </div>
      </div>

      {/* Item Catalog Data Grid */}
      <Card className="overflow-hidden">
        <EditRegisterButton className="border-b border-[var(--erp-card-border)] px-4 py-2.5" label="Edit catalog item" choices={filteredItems.map(item => ({ collection: 'items', id: item.id, label: item.sku, detail: item.name }))} />
        {filteredItems.length === 0 ? (
          <EmptyState
            title="No items found"
            description="Clear the search filter or create a new raw material, wound motor, or finished fan SKU."
            actionLabel="Reset Filters"
            onAction={() => {
              setSearch('');
              setRoleFilter('all');
            }}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px]">
              <thead className="bg-[#FAFAFC] dark:bg-[#181A22] text-[11.5px] text-[#71717A] border-b border-[#EBEBF0] dark:border-[#242630]">
                <tr>
                  <th className="py-3 px-5 font-medium">SKU</th>
                  <th className="py-3 px-4 font-medium">Item Name &amp; Role</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-3 font-medium">Base Unit</th>
                  <th className="py-3 px-4 font-medium text-right">On Hand</th>
                  {perms.canViewUnitCosts && (
                    <th className="py-3 px-4 font-medium text-right">Weighted Avg Cost</th>
                  )}
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-5 font-medium text-right">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F0F4] dark:divide-[#20222C]">
                {filteredItems.map((item) => {
                  const isLow = item.reorderLevel > 0 && item.onHand <= item.reorderLevel;
                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-[#FAFAFC] dark:hover:bg-[#181A22] transition-colors"
                    >
                      <td className="py-3 px-5 font-mono text-xs font-semibold text-[#111114] dark:text-white whitespace-nowrap">
                        {item.sku}
                      </td>
                      <td className="py-3 px-4">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('overview');
                            navigate('catalog', 'items', { selectedId: item.id });
                          }}
                          className="text-left font-medium text-[#111114] dark:text-white hover:text-[var(--accent-ink)] transition-colors cursor-pointer"
                        >
                          {item.name}
                        </button>
                        <div className="text-[11px] text-[#8A8A96]">{ROLE_LABELS[item.role]}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                        {item.category}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs text-[#52525B] dark:text-[#A1A1AA]">
                        {item.baseUnit}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        <span
                          className={
                            isLow
                              ? 'font-semibold text-[var(--erp-danger)]'
                              : 'text-[#111114] dark:text-white font-semibold'
                          }
                        >
                          {formatQty(item.onHand)}
                        </span>
                        {isLow && <div className="text-xs text-[var(--erp-danger)]">Reorder at {item.reorderLevel}</div>}
                      </td>
                      {perms.canViewUnitCosts && (
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-[#111114] dark:text-white">
                          {formatPKR(item.weightedAvgCost)}
                        </td>
                      )}
                      <td className="py-3 px-4">
                        <StatusLabel status={item.status} />
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailTab('overview');
                            navigate('catalog', 'items', { selectedId: item.id });
                          }}
                          className="text-xs font-semibold text-[var(--accent-ink)] hover:underline cursor-pointer"
                        >
                          Details →
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Create Item Modal with Validation & Walkthrough Preset */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create item"
        subtitle="Choose how the item is used and how it is counted in stock."
      >
        <div className="mb-4 p-3 rounded-xl bg-[#FAFAFC] dark:bg-[#191B23] border border-[#EBEBF0] dark:border-[#262833] flex items-center justify-between gap-3">
          <div className="text-xs text-[#52525B] dark:text-[#A1A1AA]">
            Try an example with 24 SWG copper wire.
          </div>
          <button
            type="button"
            onClick={fillCopperWalkthrough}
            className="text-xs font-semibold text-[var(--accent-ink)] hover:underline whitespace-nowrap cursor-pointer"
          >
            Use sample values
          </button>
        </div>

        <form onSubmit={handleCreateItemSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="item-sku" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Item code (SKU) *
              </label>
              <input
                id="item-sku"
                type="text"
                placeholder="e.g., RM-CU-24G"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className={inputClass}
              />
              <FieldError message={formErrors.sku} />
            </div>

            <div>
              <label htmlFor="item-role" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Item type *
              </label>
              <SearchableDropdown id="item-role" placeholder="Choose an item type" value={itemRole}
                onChange={value => setItemRole(value as ItemRole)}
                options={[
                  { value: 'raw_material', label: 'Raw Material' },
                  { value: 'subassembly', label: 'Wound motor (internal part)' },
                  { value: 'finished_good', label: 'Finished Good (Ceiling Fan)' },
                  { value: 'recoverable_scrap', label: 'Recoverable Scrap' },
                ]} />
            </div>
          </div>

          <div>
            <label htmlFor="item-name" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
              Item Name *
            </label>
            <input
              id="item-name"
              type="text"
              placeholder="e.g., Enamelled Copper Wire 24 SWG (Grade-A)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
            <FieldError message={formErrors.name} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="item-category" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Category
              </label>
              <SearchableDropdown id="item-category" placeholder="Choose a category" value={category}
                onChange={setCategory}
                options={[
                  { value: 'Copper & Winding', label: 'Copper & Winding' },
                  { value: 'Electrical Steel', label: 'Electrical Steel' },
                  { value: 'Body & Blades', label: 'Body & Blades' },
                  { value: 'Electrical Parts', label: 'Electrical Parts' },
                  { value: 'Wound Motors', label: 'Wound Motors' },
                  { value: 'Ceiling Fans', label: 'Ceiling Fans' },
                  { value: 'Packaging', label: 'Packaging' },
                  { value: 'Scrap & Recovery', label: 'Scrap & Recovery' },
                ]} />
            </div>

            <div>
              <label htmlFor="item-unit" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Stock unit *
              </label>
              <SearchableDropdown id="item-unit" placeholder="Choose a unit" value={baseUnit}
                onChange={value => setBaseUnit(value as BaseUnit)}
                options={[
                  { value: 'kg', label: 'Kilograms (kg)' },
                  { value: 'pcs', label: 'Pieces (pcs)' },
                  { value: 'unit', label: 'Units (unit)' },
                  { value: 'set', label: 'Sets (set)' },
                ]} />
            </div>

            <div>
              <label htmlFor="item-status" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Status
              </label>
              <SearchableDropdown id="item-status" placeholder="Choose an item status" value={status}
                onChange={value => setStatus(value as ItemStatus)}
                options={[
                  { value: 'active', label: 'Active' },
                  { value: 'draft', label: 'Draft' },
                  { value: 'inactive', label: 'Inactive' },
                ]} />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="item-reorder" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Reorder Level ({baseUnit})
              </label>
              <input
                id="item-reorder"
                type="number"
                min="0"
                step={baseUnit === 'kg' ? '0.01' : '1'}
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                aria-describedby="item-reorder-help"
                className={inputClass}
              />
              <p id="item-reorder-help" className="mt-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">Flag the item when stock reaches this amount.</p>
              <FieldError message={formErrors.reorderLevel} />
            </div>

            <div>
              <label htmlFor="item-cost" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
                Starting cost per unit (PKR)
              </label>
              <input
                id="item-cost"
                type="number"
                min="0"
                step="0.01"
                value={initialCost}
                onChange={(e) => setInitialCost(e.target.value)}
                aria-describedby="item-cost-help"
                className={inputClass}
              />
              <p id="item-cost-help" className="mt-1 text-xs text-[#52525B] dark:text-[#A1A1AA]">Leave blank if the first delivery will set the cost.</p>
              <FieldError message={formErrors.initialCost} />
            </div>
          </div>

          <div>
            <label htmlFor="item-note" className="block text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] mb-1">
              Item notes
            </label>
            <input
              id="item-note"
              type="text"
              placeholder="Optional gauge, finish, or tolerance notes"
              value={specNote}
              onChange={(e) => setSpecNote(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Save item
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
