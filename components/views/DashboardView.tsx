'use client';

import { parchiReminders } from '@/lib/parchi';
import { collectionStatusLabel, collectionSummary, pendingCollections } from '@/lib/collections';
import { CollectionDetail } from './CollectionDetail';
import { DashboardDatePicker } from './DashboardDatePicker';

import { ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, Boxes, Check, CircleHelp, ClipboardCheck, Download, Factory, Fan, Package, TrendingUp, TriangleAlert, Truck, Wallet, type LucideIcon } from '@/components/ui/icons';
import { secondaryBtnClass } from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';
import { ActivityHeatmap, ProductionChart } from '@/components/views/DashboardCharts';
import { activityMonths, dashboardRangeLabel, previousDashboardRange, recordsInRange } from '@/lib/dashboard-data';
import { formatPKR, formatQty, getRolePermissions } from '@/lib/erp-engine';
import { inventoryValue } from '@/lib/inventory-cost';
import { agedBalances, partyActivity } from '@/lib/party-ledger';
import { factoryDate } from '@/lib/procurement';
import { postedProfitAndLoss } from '@/lib/posted-reports';
import { useErp } from '@/lib/erp-store';
import { useEffect, useMemo, useState } from 'react';

// KPI entrance plays once per period per session; a tool opened many times a day should not replay it.
const animatedRanges = new Set<string>();

type Indicator = {
  label: string;
  tone: 'neutral' | 'positive' | 'negative';
  icon?: LucideIcon;
};

type Metric = {
  label: string;
  description: string;
  value: string;
  note: string;
  icon: LucideIcon;
  action: () => void;
  indicator?: Indicator;
};

const indicatorColors: Record<Indicator['tone'], string> = {
  neutral: 'bg-surface-3 text-fg-2',
  positive: 'bg-success-soft text-success',
  negative: 'bg-danger-soft text-danger',
};

function percentage(value: number) {
  return `${value.toLocaleString('en-GB', { maximumFractionDigits: 1 })}%`;
}

function trend(current: number, previous: number): Indicator | undefined {
  if (previous <= 0) return undefined;
  const change = Math.round((current - previous) / previous * 1_000) / 10;
  return {
    label: `${change > 0 ? '+' : ''}${percentage(change)} vs prior`,
    tone: change > 0 ? 'positive' : change < 0 ? 'negative' : 'neutral',
    icon: change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : undefined,
  };
}

export function DashboardView() {
  const { data, liveThekaLines, navigate, role, dashboardRange: range, setDashboardRange, setWalkthroughOpen } = useErp();
  const permissions = getRolePermissions(role);
  const rangeKey = range.start + '_' + range.end;
  const animateFigures = useMemo(() => !animatedRanges.has(rangeKey), [rangeKey]);
  useEffect(() => { animatedRanges.add(rangeKey); }, [rangeKey]);
  const postedRuns = recordsInRange(data.productionRuns, range).filter((run) => run.status === 'posted');
  const production = (['winding', 'assembly'] as const).map((stage) => {
    const runs = postedRuns.filter((run) => run.stage === stage);
    return {
      stage,
      label: stage === 'winding' ? 'Sub-assembly' : 'Final assembly',
      accepted: runs.reduce((sum, run) => sum + run.goodQty, 0),
      rejected: runs.reduce((sum, run) => sum + run.rejectQty, 0),
    };
  });
  const { accepted: fansMade, rejected: fansRejected } = production[1];
  const inspectedFans = fansMade + fansRejected;
  const postedInvoices = recordsInRange(data.salesInvoices, range).filter(invoice => invoice.status === 'posted');
  const priorRange = previousDashboardRange(range);
  const priorRuns = recordsInRange(data.productionRuns, priorRange).filter((run) => run.status === 'posted');
  const priorOutput = priorRuns.reduce((sum, run) => sum + run.goodQty, 0);
  const priorFans = priorRuns.reduce((sum, run) => run.stage === 'assembly' ? sum + run.goodQty : sum, 0);
  const priorPnl = postedProfitAndLoss(data, priorRange.start, priorRange.end);
  const stockValue = data.items.reduce((sum, item) => sum + inventoryValue(item), 0);
  const movements = recordsInRange(data.stockMovements, range);
  const netStockMovement = movements.reduce((sum, move) => sum + (move.direction === 'in' ? move.totalValue : -move.totalValue), 0);
  const pnl = postedProfitAndLoss(data, range.start, range.end);

  const pendingBatches = data.productionRuns.filter((run) => run.status === 'pending_approval');
  const lowStock = data.items.filter((item) => item.reorderLevel > 0 && item.onHand <= item.reorderLevel);
  const receivables = partyActivity(data, 'ar');
  const today = factoryDate();
  const overdueDealers = data.dealers.filter(dealer => {
    const aging = agedBalances(data.salesInvoices.filter(invoice => invoice.dealerId === dealer.id && invoice.status === 'posted'),
      receivables.get(dealer.id) ?? [], today);
    return aging.upTo30 > 0 || aging.over30 > 0;
  });
  const collections = pendingCollections(data, today);
  const collectionTotals = collectionSummary(collections);
  const overdueCollections = collections.filter(row => row.status === 'overdue').sort((a, b) => b.daysPastDue - a.daysPastDue || b.balance - a.balance);
  const [collectionDetail, setCollectionDetail] = useState<string | null>(null);
  const openCollections = (filter?: string) => navigate('sales', 'payment_collections', filter ? { filter } : undefined);
  const unpaidTheka = liveThekaLines.filter((line) => line.paymentStatus === 'unpaid')
    .reduce((sum, line) => sum + line.netPay, 0);
  const periodLabel = dashboardRangeLabel(range);
  const stockAction = () => navigate('inventory', 'stock_movements');
  const lowStockAction = () => navigate('inventory', 'stock', { filter: 'low_stock' });
  const salesAction = () => navigate('sales', 'sales_invoices');
  const productionAction = () => navigate('production', 'production_runs', { filter: 'posted' });

  const stockIndicator: Indicator = {
    label: `${lowStock.length} low now`,
    tone: lowStock.length ? 'negative' : 'positive',
    icon: lowStock.length ? TriangleAlert : Check,
  };
  const fanMetric: Metric = {
    label: 'Finished products',
    description: 'Products accepted this period',
    value: formatQty(fansMade),
    note: inspectedFans ? `${percentage(fansMade / inspectedFans * 100)} yield · ${formatQty(fansRejected)} rejected` : 'No assembly output posted',
    icon: Fan,
    action: productionAction,
    indicator: trend(fansMade, priorFans),
  };
  const metrics: Metric[] = permissions.canViewAccountsCogs ? [
    {
      label: 'Net sales',
      description: 'Dealer sales this period',
      value: formatPKR(pnl.netSales, true),
      note: Math.abs(pnl.netSales) >= 100_000 ? formatPKR(pnl.netSales) : 'Posted dealer sales',
      icon: Banknote,
      action: salesAction,
      indicator: trend(pnl.netSales, priorPnl.netSales) ?? {
        label: `${postedInvoices.length} ${postedInvoices.length === 1 ? 'invoice' : 'invoices'}`,
        tone: 'neutral',
      },
    },
    {
      label: 'Gross profit',
      description: 'Sales after the cost of goods sold',
      value: formatPKR(pnl.grossProfit, true),
      note: Math.abs(pnl.grossProfit) >= 100_000 ? formatPKR(pnl.grossProfit) : 'Sales after the cost of goods sold',
      icon: TrendingUp,
      action: () => navigate('reports', 'profit_loss'),
      indicator: trend(pnl.grossProfit, priorPnl.grossProfit) ?? {
        label: `${percentage(pnl.grossMarginPct)} margin`,
        tone: pnl.grossProfit > 0 ? 'positive' : pnl.grossProfit < 0 ? 'negative' : 'neutral',
        icon: pnl.grossProfit > 0 ? Check : pnl.grossProfit < 0 ? TriangleAlert : undefined,
      },
    },
    { label: 'Net stock movement', description: 'Value in minus value out', value: formatPKR(netStockMovement, true), note: `Current stock value ${formatPKR(stockValue, true)}`, icon: Boxes, action: stockAction, indicator: stockIndicator },
    fanMetric,
  ] : [
    fanMetric,
    { label: 'Stock movements', description: 'Stock entries in this period', value: formatQty(movements.length), note: 'Current stock levels', icon: Boxes, action: stockAction, indicator: stockIndicator },
  ];

  const parchiDue = parchiReminders(data, factoryDate());
  const attention = [
    ...(pendingBatches.length ? [{
      label: 'Production waiting for approval',
      detail: `${pendingBatches.length} ${pendingBatches.length === 1 ? 'batch needs' : 'batches need'} review`,
      icon: ClipboardCheck,
      action: () => navigate('production', 'production_runs', { filter: 'pending_approval' }),
    }] : []),
    ...(lowStock.length ? [{
      label: 'Materials to reorder',
      detail: `${lowStock[0].name} · ${formatQty(lowStock[0].onHand, lowStock[0].baseUnit)} left`,
      icon: TriangleAlert,
      critical: true,
      action: lowStockAction,
    }] : []),
    ...(permissions.canViewAccountsCogs && overdueDealers.length ? [{
      label: 'Overdue dealer payments',
      detail: `${overdueDealers.length} ${overdueDealers.length === 1 ? 'dealer has' : 'dealers have'} an overdue balance`,
      icon: Wallet,
      critical: true,
      action: () => openCollections('overdue'),
    }] : []),
    ...(permissions.canViewAccountsCogs && parchiDue.overdue.length ? [{
      label: 'Overdue parchis',
      detail: `${parchiDue.overdue.length} ${parchiDue.overdue.length === 1 ? 'parchi' : 'parchis'} · ${formatPKR(parchiDue.overdueAmount)} outstanding`,
      icon: Wallet,
      critical: true,
      action: () => navigate('finance', 'parchi', { filter: 'overdue' }),
    }] : []),
    ...(permissions.canViewAccountsCogs && parchiDue.dueSoon.length ? [{
      label: 'Parchis due soon',
      detail: `${parchiDue.dueSoon.length} due in the next 3 days · ${formatPKR(parchiDue.dueSoonAmount)}`,
      icon: Wallet,
      action: () => navigate('finance', 'parchi', { filter: 'due_soon' }),
    }] : []),
    ...(permissions.canViewPayrollTotals && unpaidTheka > 0 ? [{
      label: 'Thursday piecework pay (theka)',
      detail: `${formatPKR(unpaidTheka)} still unpaid`,
      icon: Wallet,
      action: () => navigate('hr_payroll', 'thursday_theka'),
    }] : []),
  ];

  function exportSummary() {
    const csv = [
      ['Reporting period', periodLabel],
      ['Net sales (PKR)', pnl.netSales],
      ['Cost of goods sold (PKR)', pnl.totalCogs],
      ['Gross profit (PKR)', pnl.grossProfit],
      ['Net stock movement (PKR)', netStockMovement],
      ['Current stock value (PKR)', stockValue],
      ['Products made', fansMade],
    ].map(row => row.map(value => typeof value === 'string' ? '"' + value.replaceAll('"', '""') + '"' : value).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `gms-fans-summary-${rangeKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const quickTasks = [
    { label: 'Receive materials', detail: 'Goods receipt against a PO', icon: Truck, action: () => navigate('purchasing', 'goods_receipts') },
    { label: 'Record sub-assembly', detail: 'Motor winding or other sub-assembly batch', icon: Factory, action: () => navigate('production', 'motor_winding') },
    { label: 'Record final assembly', detail: 'Finished product batch', icon: Fan, action: () => navigate('production', 'fan_assembly') },
    { label: 'Open item catalog', detail: 'SKUs, recipes and stock settings', icon: Package, action: () => navigate('master_data', 'items') },
    { label: 'Try the sample workflow', detail: 'Guided tour, purchase to P&L', icon: CircleHelp, action: () => setWalkthroughOpen(true) },
  ];

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-[22px] font-semibold leading-7 tracking-[-0.02em]">Factory overview</h1>
          <p className="mt-1 text-[13px] text-fg-3">Posted records for {periodLabel}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardDatePicker range={range} onChange={setDashboardRange} />
          {permissions.canViewAccountsCogs && <button type="button" className={secondaryBtnClass} onClick={exportSummary}>
            <Download aria-hidden="true" /> Export
          </button>}
        </div>
      </header>

      <section aria-label="Key figures" className={cn('grid grid-cols-2 overflow-hidden rounded-xl border border-edge bg-surface shadow-(--erp-card-shadow)',
        permissions.canViewAccountsCogs ? 'xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(0,1.3fr)]' : 'max-w-2xl')}>
        {metrics.map((metric, index) => (
          <button key={metric.label} type="button" onClick={metric.action} style={{ ['--stagger' as string]: index }}
            className={cn('group relative flex min-w-0 flex-col p-3.5 text-left transition-colors hover:bg-surface-2 sm:min-h-[9.5rem] sm:p-5',
              animateFigures && 'erp-metric',
              index % 2 === 1 && 'border-l border-line',
              index > 1 && 'border-t border-line xl:border-t-0',
              index > 0 && 'xl:border-l')}>
            <span className="flex w-full items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-fg-2">
                <metric.icon className="size-4 shrink-0 text-fg-3" aria-hidden="true" />
                <span className="truncate">{metric.label}</span>
              </span>
              <ArrowRight className="size-3.5 shrink-0 -translate-x-1 text-fg-4 opacity-0 transition-[opacity,translate,color] duration-200 ease-(--ease-out-quint) group-hover:translate-x-0 group-hover:text-accent-ink group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" />
            </span>
            <span className="mt-3 overflow-hidden text-[20px] font-semibold leading-7 tracking-[-0.03em] tabular-nums sm:mt-4 sm:text-[28px] sm:leading-8">
              <span className={animateFigures ? 'erp-value-roll' : undefined} key={metric.value}>{metric.value}</span>
            </span>
            <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
              {metric.indicator && (
                <span className={`inline-flex h-5 items-center gap-1 rounded-md px-1.5 font-medium tabular-nums ${indicatorColors[metric.indicator.tone]}`}>
                  {metric.indicator.icon && <metric.indicator.icon className="size-3 shrink-0" aria-hidden="true" />}
                  {metric.indicator.label}
                </span>
              )}
              <span className="tabular-nums">{metric.note}</span>
            </span>
            <span className="sr-only">{metric.description}</span>
          </button>
        ))}
        {permissions.canViewAccountsCogs && <div style={{ ['--stagger' as string]: metrics.length }}
          className={cn('col-span-2 flex min-w-0 flex-col border-t border-line xl:col-span-1 xl:border-l xl:border-t-0', animateFigures && 'erp-metric')}>
          <button type="button" onClick={() => openCollections()} className="group flex min-w-0 flex-col p-3.5 pb-2 text-left transition-colors hover:bg-surface-2 sm:p-5 sm:pb-3">
            <span className="flex w-full items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 text-[13px] font-medium text-fg-2">
                <Wallet className="size-4 shrink-0 text-fg-3" aria-hidden="true" />
                <span className="truncate">To collect</span>
              </span>
              <ArrowRight className="size-3.5 shrink-0 -translate-x-1 text-fg-4 opacity-0 transition-[opacity,translate,color] duration-200 ease-(--ease-out-quint) group-hover:translate-x-0 group-hover:text-accent-ink group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden="true" />
            </span>
            <span className="mt-3 overflow-hidden text-[20px] font-semibold leading-7 tracking-[-0.03em] tabular-nums sm:mt-4 sm:text-[28px] sm:leading-8">
              <span className={animateFigures ? 'erp-value-roll' : undefined} key={collectionTotals.total}>{formatPKR(collectionTotals.total, true)}</span>
            </span>
            <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-fg-3">
              <span className={`inline-flex h-5 items-center gap-1 rounded-md px-1.5 font-medium tabular-nums ${indicatorColors[collectionTotals.overdueCount ? 'negative' : 'positive']}`}>
                {collectionTotals.overdueCount ? <TriangleAlert className="size-3 shrink-0" aria-hidden="true" /> : <Check className="size-3 shrink-0" aria-hidden="true" />}
                {collectionTotals.overdueCount ? `${collectionTotals.overdueCount} overdue · ${formatPKR(collectionTotals.overdue, true)}` : 'Nothing overdue'}
              </span>
              <span className="tabular-nums">{collectionTotals.count} {collectionTotals.count === 1 ? 'invoice' : 'invoices'} · {collectionTotals.customers} {collectionTotals.customers === 1 ? 'customer' : 'customers'}</span>
            </span>
            <span className="sr-only">Money customers still owe on sales invoices</span>
          </button>
          {overdueCollections.length > 0 && <ul aria-label="Overdue payments" className="border-t border-line px-1.5 py-1.5 sm:px-2.5">
            {overdueCollections.slice(0, 3).map(row => <li key={row.id}>
              <button type="button" onClick={() => setCollectionDetail(row.id)}
                className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-danger-soft/60">
                <span className="size-1.5 shrink-0 self-start mt-1.5 rounded-full bg-danger" aria-hidden="true" />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium text-fg">{data.dealers.find(dealer => dealer.id === row.customerId)?.name ?? 'Unknown customer'}</span>
                  <span className="block truncate text-fg-3">{collectionStatusLabel(row)}</span></span>
                <span className="shrink-0 font-semibold tabular-nums text-danger">{formatPKR(row.balance, true)}</span>
              </button>
            </li>)}
            {overdueCollections.length > 3 && <li><button type="button" onClick={() => openCollections('overdue')}
              className="w-full rounded-md px-2 py-1 text-left text-xs font-medium text-accent-ink hover:bg-surface-2">See all {overdueCollections.length} overdue</button></li>}
          </ul>}
        </div>}
      </section>


      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ActivityHeatmap rangeKey={rangeKey} months={activityMonths(data, postedRuns, range, permissions.canViewAccountsCogs)}
          canSeeSales={permissions.canViewAccountsCogs} previous={{ sales: priorPnl.netSales, production: priorOutput }} onOpenSales={salesAction} />
        <ProductionChart key={`production-${rangeKey}`} production={production} onOpen={productionAction} />
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="attention-title" className="min-w-0 rounded-xl border border-edge bg-surface shadow-(--erp-card-shadow)">
          <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-3.5">
            <h2 id="attention-title" className="text-[13px] font-semibold">Needs attention</h2>
            <span className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums',
              attention.length ? 'bg-danger-soft text-danger' : 'bg-success-soft text-success')}>{attention.length}</span>
          </div>
          {attention.length ? (
            <ul className="p-1.5">
              {attention.map(({ label, detail, icon: Icon, action, critical }) => (
                <li key={label} className="min-w-0">
                  <button type="button" onClick={action} className="group flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-2">
                    <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', critical ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent-ink')}>
                      <Icon className="size-[18px]" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium">{label}</span>
                      <span className="line-clamp-2 block text-[13px] text-fg-3 tabular-nums">{detail}</span>
                    </span>
                    <ArrowRight className="size-3.5 shrink-0 text-fg-4 transition-[translate,color] duration-200 ease-(--ease-out-quint) group-hover:translate-x-0.5 group-hover:text-fg-2" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <div className="flex items-center gap-3 px-5 py-6 text-[13px] text-fg-3">
            <span className="grid size-8 place-items-center rounded-lg bg-success-soft text-success"><Check className="size-4" aria-hidden="true" /></span>
            Nothing needs your attention. Everything posted is in order.
          </div>}
        </section>

        <section aria-labelledby="quick-tasks" className="min-w-0 rounded-xl border border-edge bg-surface shadow-(--erp-card-shadow)">
          <div className="border-b border-line px-5 py-3.5">
            <h2 id="quick-tasks" className="text-[13px] font-semibold">Quick tasks</h2>
          </div>
          <ul className="p-1.5">
            {quickTasks.map(({ label, detail, icon: Icon, action }) => (
              <li key={label}>
                <button type="button" onClick={action} className="group flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-surface-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-md border border-line bg-surface-2 text-fg-2 transition-colors group-hover:border-line-strong group-hover:bg-surface group-hover:text-accent-ink">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{label}</span>
                    <span className="block truncate text-xs text-fg-3">{detail}</span>
                  </span>
                  <ArrowRight className="size-3.5 shrink-0 text-fg-4 opacity-0 transition-[opacity,translate] duration-200 ease-(--ease-out-quint) group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      {collectionDetail && <CollectionDetail rowId={collectionDetail} onClose={() => setCollectionDetail(null)} />}
    </div>
  );
}
