'use client';

import { EditRegisterButton } from './EditRegisterButton';

import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowLeftRight, Calculator, Layers3, Recycle, SlidersHorizontal } from '@/components/ui/icons';
import { adjustedMovementCost } from '@/lib/cost-adjustments';
import { costTotal, inventoryValue } from '@/lib/inventory-cost';
import { ReversePostingButton } from './ReversePostingButton';
import { useErp } from '@/lib/erp-store';
import { formatQty, getRolePermissions } from '@/lib/erp-engine';
import { factoryDate } from '@/lib/procurement';
import { purchaseMoney as money } from '@/lib/print-purchase';
import type { CatalogItem, MovementSource, StockMovement } from '@/lib/erp-types';
import { ITEM_KINDS, UNIT_LABELS, availableStock, itemKind } from '@/lib/item-master';
import { itemCategory, productCategories } from '@/lib/product-categories';
import { ListTools, PeriodNote, filterByPeriod, useListPeriod } from '@/components/ui/PeriodFilter';
import { Card, EmptyState, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, StatusLabel, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { cn } from '@/lib/utils';
import { StockAdjustmentsView } from './StockAdjustmentsView';
import { Select } from '@/components/ui/Select';

const stockTabs = [
  { id: 'all', label: 'All stock', description: 'Current quantities and reorder levels for catalog items.' },
  ...Object.entries(ITEM_KINDS).map(([id, config]) => ({ id, label: config.label, description: 'Current stock and units for this category.' })),
  { id: 'valuation', label: 'Valuation', description: 'Stock value at each item’s current weighted average cost.' },
  { id: 'quality_hold', label: 'Quality hold', description: 'Items excluded from available stock pending inspection.' },
  { id: 'movements', label: 'Stock movements', description: 'Trace stock receipts, production, sales, returns, and adjustments.' },
];

const sourceLabels: Record<MovementSource, string> = {
  goods_receipt: 'Supplier receipts',
  purchase_return: 'Supplier returns',
  motor_winding: 'Sub-assembly',
  fan_assembly: 'Final assembly',
  sales_invoice: 'Sales invoices',
  sales_return: 'Customer returns',
  quality_hold: 'Placed on quality hold',
  quality_release: 'Released from quality hold',
  scrap_adjustment: 'Stock adjustments',
  damage_repair: 'Damage repairs',
};
const partySources: ReadonlySet<MovementSource> = new Set(['goods_receipt', 'purchase_return', 'sales_invoice', 'sales_return', 'damage_repair']);
const movementOptions = [{ value: 'all', label: 'All movement types' }, { value: 'party', label: 'Supplier and customer movements' },
  ...Object.entries(sourceLabels).map(([value, label]) => ({ value, label }))];
const muted = 'text-sm text-fg-3 dark:text-fg-3';

const isLow = (item: CatalogItem) => item.reorderLevel > 0 && availableStock(item) <= item.reorderLevel;
const stockLocation = (item: CatalogItem) => item.profile?.location ?? ITEM_KINDS[itemKind(item)].location;

function InventoryTable({ columns, rows, empty, footer }: {
  columns: string[];
  rows: { id: string; cells: ReactNode[] }[];
  empty: string;
  footer?: ReactNode;
}) {
  if (!rows.length) return <EmptyState title={empty} description="Try clearing the search or changing the filter." />;
  return <div className="overflow-x-auto">
    <table className="w-full text-left tabular-nums">
      <thead className="border-b border-line bg-surface-2 text-fg-3 dark:border-line dark:bg-surface dark:text-fg-3">
        <tr>{columns.map(column => <th key={column} scope="col" className="whitespace-nowrap px-4 py-3 font-medium">{column}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-line dark:divide-line">
        {rows.map(row => <tr key={row.id}>{row.cells.map((cell, i) => <td key={columns[i]} className="px-4 py-3">{cell}</td>)}</tr>)}
      </tbody>
      {footer && <tfoot className="border-t border-line bg-surface-2 dark:border-line dark:bg-surface">
        <tr><td colSpan={columns.length} className="px-4 py-3 text-right">{footer}</td></tr>
      </tfoot>}
    </table>
  </div>;
}

export function InventoryView() {
  const { data, route, navigate, role } = useErp();
  const canViewCost = getRolePermissions(role).canViewUnitCosts;
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useListPeriod('stock_movements');
  const [family, setFamily] = useState('all');
  const categories = productCategories(data);
  const [location, setLocation] = useState('all');
  const today = factoryDate();
  const monthStart = today.slice(0, 7) + '-01';
  const items = new Map(data.items.map(item => [item.id, item]));
  const lowStock = data.items.filter(isLow);
  const monthly = data.stockMovements.filter(move => move.date >= monthStart && move.date <= today && move.unit === 'kg');
  const scrap = monthly.filter(move => items.get(move.itemId)?.role === 'recoverable_scrap');
  const fromProduction = (move: (typeof scrap)[number]) => move.sourceType === 'motor_winding' || move.sourceType === 'fan_assembly';
  const scrapRecovered = scrap.filter(fromProduction).reduce((sum, move) => sum + (move.direction === 'in' ? move.quantity : -move.quantity), 0);
  const scrapIssued = scrap.filter(move => move.direction === 'out' && !fromProduction(move)).reduce((sum, move) => sum + move.quantity, 0);
  const copperReceived = monthly.filter(move => {
    const item = items.get(move.itemId);
    return move.sourceType === 'goods_receipt' && move.direction === 'in' && item && itemKind(item) === 'wire';
  })
    .reduce((sum, move) => sum + move.quantity, 0);

  const movementTab = route.subpage === 'stock_movements';
  const oldFilter: Record<string, string> = { finished_good: 'fan', subassembly: 'motor', raw_material: 'component', recoverable_scrap: 'scrap' };
  const requested = stockTabs.find(entry => entry.id === (oldFilter[route.filter ?? ''] ?? route.filter) && entry.id !== 'movements');
  const tab = movementTab ? 'movements' : requested && (requested.id !== 'valuation' || canViewCost) ? requested.id : 'all';
  const section = stockTabs.find(entry => entry.id === tab)!;
  const lowOnly = !movementTab && route.filter === 'low_stock';
  const activeOnly = !movementTab && route.filter === 'active_items';
  const source = route.filter ?? 'all';
  const query = search.trim().toLowerCase();
  const matches = (...values: (string | undefined)[]) => values.join(' ').toLowerCase().includes(query);
  const selectStock = (filter?: string) => navigate('inventory', 'stock', { filter });
  const selectMovements = (filter?: string) => navigate('inventory', 'stock_movements', { filter });
  const openTab = (id: string) => id === 'movements' ? selectMovements() : selectStock(id === 'all' ? undefined : id);

  const suppliers = new Map(data.suppliers.map(entry => [entry.id, entry.name]));
  const customers = new Map(data.dealers.map(entry => [entry.id, entry.name]));
  const receipts = new Map(data.goodsReceipts.map(entry => [entry.grnNumber, entry]));
  const invoices = new Map(data.salesInvoices.map(entry => [entry.invoiceNumber, entry]));
  const recipes = new Map(data.boms.map(entry => [entry.id, entry]));
  const production = new Map(data.productionRuns.map(entry => [entry.batchNumber, entry]));
  const locationOptions = [...new Set(data.items.map(stockLocation))].sort();
  function movementParty(move: StockMovement) {
    if (move.sourceType === 'goods_receipt') return suppliers.get(receipts.get(move.sourceRef)?.supplierId ?? '');
    if (move.sourceType === 'purchase_return') {
      const entry = data.purchaseReturns?.find(record => 'mv-' + record.id === move.id)
        ?? data.purchaseReturns?.find(record => record.number === move.sourceRef);
      return suppliers.get(entry?.manual?.partyId ?? data.goodsReceipts.find(receipt => receipt.id === entry?.receiptId)?.supplierId ?? '');
    }
    if (move.sourceType === 'sales_invoice') return customers.get(invoices.get(move.sourceRef)?.dealerId ?? '');
    if (move.sourceType === 'sales_return') {
      const entry = data.salesReturns?.find(record => 'mv-' + record.id === move.id)
        ?? data.salesReturns?.find(record => record.number === move.sourceRef);
      return customers.get(entry?.manual?.partyId ?? data.salesInvoices.find(invoice => invoice.id === entry?.invoiceId)?.dealerId ?? '');
    }
    if (move.sourceType === 'damage_repair') return customers.get(data.damageClaims?.find(claim => claim.number === move.sourceRef)?.dealerId ?? '');
  }

  const stock = movementTab ? [] : data.items.filter(item => {
    if (lowOnly && !isLow(item)) return false;
    if (activeOnly && item.status !== 'active') return false;
    if (tab === 'quality_hold' && !(item.heldQty && item.heldQty > 0)) return false;
    if (tab !== 'quality_hold' && tab !== 'valuation' && tab !== 'all' && itemKind(item) !== tab) return false;
    if (family !== 'all' && itemCategory(item, categories)?.id !== family) return false;
    if (location !== 'all' && stockLocation(item) !== location) return false;
    return matches(item.sku, item.name, item.category, item.specNote, ...Object.values(item.profile?.specs ?? {}));
  });
  const searchedMoves = movementTab ? data.stockMovements.map(move => ({ move, party: movementParty(move) }))
    .filter(({ move, party }) => (source === 'all' || move.sourceType === source || (source === 'party' && partySources.has(move.sourceType)))
      && matches(items.get(move.itemId)?.sku, items.get(move.itemId)?.name, move.sourceRef, move.notes, move.lot, party, sourceLabels[move.sourceType]))
    .sort((a, b) => b.move.date.localeCompare(a.move.date)) : [];
  const { shown: moves, hidden: hiddenMoves } = filterByPeriod(searchedMoves, period, ({ move }) => move.date);
  const valuation = tab === 'valuation' && canViewCost;
  const metrics = [
    ...(canViewCost ? [{ label: 'Stock value', value: money(data.items.reduce((sum, item) => sum + inventoryValue(item), 0)),
      detail: 'At weighted average cost', icon: Calculator, action: () => selectStock('valuation') }] : []),
    { label: 'Active items', value: formatQty(data.items.filter(item => item.status === 'active').length), detail: 'Active catalog items', icon: Layers3, action: () => selectStock('active_items') },
    { label: 'Low stock', value: formatQty(lowStock.length), detail: 'At or below reorder level', icon: AlertTriangle, action: () => selectStock('low_stock'), critical: lowStock.length > 0 },
    { label: 'Production scrap recovered this month', value: formatQty(scrapRecovered, 'kg'), detail: 'By weight, net of production reversals', icon: Recycle, action: () => selectStock('scrap') },
  ];

  if (route.subpage === 'scrap_adjustments') {
    return <StockAdjustmentsView onBack={() => route.selectedId === 'stock_movements' ? selectMovements(route.filter) : selectStock(route.filter)} />;
  }

  return <div className="space-y-5">
    <PageHeader title={route.subpage === 'stock_movements' ? 'Stock movements' : 'Stock on hand'} subtitle="Check stock on hand, valuation, and movements across the factory."
      actions={<>
        <button type="button" className={secondaryBtnClass} onClick={() => selectMovements('party')}><ArrowLeftRight className="size-4" aria-hidden="true" /> Supplier and customer movements</button>
        <PrimaryButton type="button" onClick={() => navigate('inventory', 'scrap_adjustments', { selectedId: route.subpage, filter: route.filter })}><SlidersHorizontal className="size-4" aria-hidden="true" /> Stock adjustments</PrimaryButton>
      </>} />
    <section aria-label="Inventory summary" className={cn('grid grid-cols-2 gap-3', canViewCost ? 'xl:grid-cols-4' : 'xl:grid-cols-3')}>
      {metrics.map(({ label, value, icon: Icon, detail, action, critical }) => <Card key={label} interactive>
        <button type="button" onClick={action} className="flex h-full w-full flex-col items-start rounded-2xl p-3 text-left sm:p-4">
          <span className="flex items-center gap-2 text-sm font-medium"><Icon className={cn('size-4 shrink-0', critical && 'text-[var(--erp-danger)]')} aria-hidden="true" />{label}</span>
          <strong className={cn('mt-2 text-xl tabular-nums', critical && 'text-[var(--erp-danger)]')}>{value}</strong>
          <span className="mt-1 text-xs text-fg-3 dark:text-fg-3">{detail}</span>
        </button>
      </Card>)}
    </section>
    <Card className="flex flex-wrap items-baseline gap-x-5 gap-y-2 px-4 py-3 text-sm">
      <strong>This month</strong>
      <span className={muted}>Copper materials received <strong className="text-fg dark:text-white">{formatQty(copperReceived, 'kg')}</strong></span>
      <span className={muted}>Recoverable scrap issued <strong className="text-fg dark:text-white">{formatQty(scrapIssued, 'kg')}</strong></span>
    </Card>
    <RegisterToolbar label="Inventory filters">
      <PageTabs label="Inventory views" tabs={stockTabs.filter(entry => entry.id !== 'valuation' || canViewCost)} active={tab} onChange={id => {
        setFamily('all');
        setLocation('all');
        openTab(id);
      }} />
      {movementTab ? <ListTools period={period} onPeriod={setPeriod} label="Movement dates">
        <RegisterSearch label="Search inventory" placeholder="Search inventory" value={search} onChange={setSearch} />
      </ListTools> : <RegisterSearch label="Search inventory" placeholder="Search inventory" value={search} onChange={setSearch} />}
    </RegisterToolbar>
    {movementTab && <PeriodNote period={period} hidden={hiddenMoves} noun="movement" onShowAll={() => setPeriod(null)} className="-mt-2" />}
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-4 dark:border-line">
        <div>
          <h2 className="text-base font-semibold">{lowOnly ? 'Low stock' : activeOnly ? 'Active items' : section.label}</h2>
          <p className={muted}>{lowOnly ? 'Items at or below their reorder level.' : activeOnly ? 'Items marked active in the catalog.' : section.description}</p>
        </div>
        {(lowOnly || activeOnly) && <button type="button" className={secondaryBtnClass} onClick={() => selectStock()}>Show all stock</button>}
        {movementTab && <SearchableDropdown aria-label="Movement type" className="w-full sm:w-60" value={source} options={movementOptions}
          onChange={value => selectMovements(value)} />}
        {!movementTab && <div className="flex flex-wrap gap-2">
          {(tab === 'all' || tab === 'fan' || tab === 'valuation') && <Select aria-label="Filter by product category" className="w-full sm:w-48" value={family} onChange={setFamily}
            options={[{ value: 'all', label: 'All categories' }, ...categories.map(category => ({ value: category.id, label: category.name }))]} />}
          <Select aria-label="Filter by default stock location" className="w-full sm:w-48" value={location} onChange={setLocation}
            options={[{ value: 'all', label: 'All locations' }, ...locationOptions.map(value => ({ value, label: value }))]} />
        </div>}
      </div>
      {!movementTab && <EditRegisterButton className="border-b border-[var(--erp-card-border)] px-4 py-2.5" label="Edit item" choices={stock.map(item => ({ collection: 'items', id: item.id, label: item.sku, detail: item.name }))} />}
      {movementTab ? <InventoryTable
        columns={['Date', 'Item', 'Movement', 'Source document', 'Supplier or customer', 'Quantity', ...(canViewCost ? ['Value', 'Cost trace'] : []), 'Notes']}
        empty="No matching stock movements"
        rows={moves.map(({ move, party }) => {
          const item = items.get(move.itemId);
          const purchaseLink = move.sourceType === 'goods_receipt' || move.sourceType === 'purchase_return';
          const batch = production.get(move.sourceRef.replace(/ \(REV\)$/, ''));
          const recipe = recipes.get(move.bomId ?? batch?.bomId ?? '');
          return { id: move.id, cells: [
            <span key="date" className="whitespace-nowrap">{move.date}</span>,
            <div key="item"><span className="font-medium">{item?.name ?? move.itemId}</span><div className="text-xs text-fg-3 dark:text-fg-3">{item?.sku}</div></div>,
            sourceLabels[move.sourceType],
            purchaseLink ? <button key="ref" type="button" className="whitespace-nowrap underline underline-offset-4" onClick={() =>
              navigate('purchasing', move.sourceType === 'goods_receipt' ? 'goods_receipts' : 'debit_notes', { selectedId: move.sourceRef })}>{move.sourceRef}</button>
              : batch ? <div key="batch"><button className="underline underline-offset-4" type="button"
                onClick={() => navigate('production', 'production_runs', { selectedId: batch.id })}>{move.sourceRef}</button>
                {recipe && <div className="text-xs">{recipe.code} · {recipe.revision}</div>}</div> : move.sourceRef,
            party ?? '—',
            <span key="qty" className={cn('whitespace-nowrap font-medium', move.direction === 'in' ? 'text-[var(--erp-success)]' : 'text-[var(--erp-danger)]')}>
              {move.direction === 'in' ? '+' : '−'}{formatQty(move.quantity, move.unit)}
            </span>,
            ...(canViewCost ? [money(move.totalValue), move.stockBefore && move.stockAfter ? <details key="trace" className="min-w-40 text-xs">
              <summary className="cursor-pointer">View calculation</summary>
              <p>Before {formatQty(move.stockBefore.quantity, move.unit)} · {money(costTotal(move.stockBefore.cost) / 100)}</p>
              <p>After {formatQty(move.stockAfter.quantity, move.unit)} · {money(costTotal(move.stockAfter.cost) / 100)}</p>
              <p>Adjusted movement value {money(costTotal(adjustedMovementCost(data, move)) / 100)}</p>
              {data.costAdjustments?.filter(note => note.movementChanges.some(change => change.movementId === move.id && Object.values(change.cost).some(Boolean)))
                .map(note => <p key={note.id}>{note.number} · {note.date}</p>)}
              {move.costSourceMovementId && <p>Original cost entry {move.costSourceMovementId}</p>}
              {move.reversesMovementId && <p>Reverses {move.reversesMovementId}</p>}
            </details> : 'Imported balance history'] : []),
            <div key="notes">{move.notes}{move.lot && <div className="text-xs">Lot / receipt: {move.lot}</div>}
              {move.sourceType === 'scrap_adjustment' && move.cost && !move.reversesMovementId &&
                !data.stockMovements.some(entry => entry.reversesMovementId === move.id) &&
                data.journalEntries.some(entry => entry.sourceRef === move.sourceRef) &&
                <ReversePostingButton kind="scrap_adjustment" reference={move.sourceRef} />}
            </div>,
          ] };
        })} /> :
        <InventoryTable columns={['Item code', 'Item', 'Default location', 'On hand', 'Available', 'On hold', 'Unit of measure', ...(valuation ? ['Average unit cost', 'Stock value'] : ['Reorder level', 'Status'])]}
          empty="No matching inventory items" rows={stock.map(item => ({ id: item.id, cells: [
            <strong key="code" className="whitespace-nowrap">{item.sku}</strong>,
            <div key="item"><button type="button" className="font-medium underline-offset-4 hover:underline" onClick={() => navigate('master_data', 'items', { selectedId: item.id })}>{item.name}</button>
              <div className="text-xs text-fg-3 dark:text-fg-3">{ITEM_KINDS[itemKind(item)].label} · {item.profile?.specs.model || item.specNote || item.category}</div></div>,
            stockLocation(item),
            <span key="on-hand" className={cn((isLow(item) || (item.status === 'active' && item.onHand <= 0)) && 'font-semibold text-[var(--erp-danger)]')}>{formatQty(item.onHand)}</span>,
            formatQty(availableStock(item)),
            formatQty(item.heldQty ?? 0),
            UNIT_LABELS[item.baseUnit],
            ...(valuation ? [money(item.weightedAvgCost), money(inventoryValue(item))] :
              [item.reorderLevel > 0 ? formatQty(item.reorderLevel) : '—',
                <StatusLabel key="status" status={isLow(item) ? 'low_stock' : item.status === 'active' && item.onHand <= 0 ? 'out_of_stock' : item.status}
                  label={isLow(item) ? 'Low stock' : item.status === 'active' ? item.onHand > 0 ? 'In stock' : 'Out of stock' : undefined} />]),
          ] }))}
          footer={valuation ? <strong>Total shown {money(stock.reduce((sum, item) => sum + inventoryValue(item), 0))}</strong> : undefined} />}
    </Card>
  </div>;
}
