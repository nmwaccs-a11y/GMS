'use client';

import { EditRegisterButton } from './EditRegisterButton';

import { BomWorkspace } from './BomWorkspace';
import { ItemCreationForm } from './ItemCreationForm';
import { FAN_FAMILIES, ITEM_KINDS, UNIT_LABELS, fanFamily, itemFields, itemKind } from '@/lib/item-master';

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Layers,
  Plus,
  Search,
} from 'lucide-react';
import { useErp } from '@/lib/erp-store';
import {
  formatPKR,
  formatQty,
  getRolePermissions,
} from '@/lib/erp-engine';
import type { CatalogItem } from '@/lib/erp-types';
import {
  Card,
  EmptyState,
  PageHeader,
  PageTabs,
  StatusLabel,
  inputClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';

export function CatalogView() {
  const {
    data,
    route,
    navigate,
    role,
  } = useErp();

  const perms = getRolePermissions(role);

  // Items state
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const selectedItemId = route.selectedId;
  const [detailTab, setDetailTab] = useState<'overview' | 'movements' | 'where_used'>('overview');
  const [createOpen, setCreateOpen] = useState(false);

  const itemsById = useMemo(
    () => Object.fromEntries(data.items.map((i) => [i.id, i])),
    [data.items]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.items.filter((item) => {
      if (roleFilter !== 'all' && itemKind(item) !== roleFilter) return false;
      if (!q) return true;
      return (
        item.sku.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        Object.values(item.profile?.specs ?? {}).join(' ').toLowerCase().includes(q)
      );
    });
  }, [data.items, roleFilter, search]);

  const activeItem: CatalogItem | null = useMemo(
    () => (selectedItemId ? itemsById[selectedItemId] ?? null : null),
    [itemsById, selectedItemId]
  );

  if (route.subpage === 'boms') return <BomWorkspace />;

  if (route.subpage === 'units_categories') return <div className="space-y-4">
    <PageHeader title="Units and item categories" subtitle="Stock units and forms used by Item Master." />
    <Card className="grid gap-3 p-4 sm:grid-cols-2">
      {Object.values(ITEM_KINDS).map(config => <div key={config.prefix} className="rounded-lg border border-[var(--erp-card-border)] p-3">
        <h2 className="font-semibold">{config.label}</h2>
        <p className="text-sm">{[...new Set(Object.values(config.subtypes).flatMap(subtype => subtype.units))].map(unit => UNIT_LABELS[unit]).join(', ')}</p>
      </div>)}
    </Card>
  </div>;

  // SUBPAGE 1 (PRIORITY): ITEM CATALOG + ITEM DETAIL (Overview / Stock Movements / Where Used)
  // =========================================================================
  if (activeItem) {
    const family = fanFamily(activeItem);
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
                <span className="font-sans">{ITEM_KINDS[itemKind(activeItem)].label}</span>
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
          onChange={(id) => setDetailTab(id as typeof detailTab)}
          tabs={[
            { id: 'overview', label: 'Overview' },
            { id: 'movements', label: 'Stock Movements', count: itemMovements.length },
            { id: 'where_used', label: 'Where Used', count: whereUsedBoms.length },
          ]}
        />

        {detailTab === 'overview' && activeItem.profile && <Card className="p-4">
          <h2 className="font-semibold">Item specifications</h2>
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
            {family && <div><dt>Fan family</dt><dd className="font-medium">{FAN_FAMILIES[family]}</dd></div>}
            <div><dt>Default stock location</dt><dd className="font-medium">{activeItem.profile.location}</dd></div>
            {Object.entries(activeItem.profile.specs).filter(([, value]) => value).map(([key, value]) =>
              <div key={key}><dt className="capitalize">{itemFields(activeItem.profile!.kind, activeItem.profile!.subtype).find(field => field.key === key)?.label ?? key}</dt>
                <dd className="font-medium">{value}</dd></div>)}
          </dl>
        </Card>}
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
                {ITEM_KINDS[itemKind(activeItem)].label}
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
            { id: 'all', label: 'All items', count: data.items.length },
            ...Object.entries(ITEM_KINDS).map(([id, config]) => ({
              id, label: config.label, count: data.items.filter(item => itemKind(item) === id).length,
            })),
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
                        <div className="text-[11px] text-[#8A8A96]">{ITEM_KINDS[itemKind(item)].label}</div>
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

      {createOpen && <ItemCreationForm onClose={() => setCreateOpen(false)} onCreated={item => {
        setCreateOpen(false);
        setDetailTab('overview');
        navigate('catalog', 'items', { selectedId: item.id });
      }} />}
    </div>
  );
}
