'use client';

import { DashboardDatePicker } from './DashboardDatePicker';

import { ArrowDownRight, ArrowRight, ArrowUpRight, Banknote, Boxes, Check, CircleHelp, ClipboardCheck, Download, Factory, Fan, Package, TrendingUp, TriangleAlert, Truck, Wallet, type LucideIcon } from 'lucide-react';
import { Card, secondaryBtnClass } from '@/components/ui/Primitives';
import { ActivityHeatmap, ProductionChart } from '@/components/views/DashboardCharts';
import { activityMonths, dashboardRangeLabel, previousDashboardRange, recordsInRange } from '@/lib/dashboard-data';
import { formatPKR, formatQty, getRolePermissions } from '@/lib/erp-engine';
import { inventoryValue } from '@/lib/inventory-cost';
import { agedBalances, partyActivity } from '@/lib/party-ledger';
import { factoryDate } from '@/lib/procurement';
import { postedProfitAndLoss } from '@/lib/posted-reports';
import { useErp } from '@/lib/erp-store';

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
  neutral: 'bg-[#F4F4F5] text-[#52525B] dark:bg-[#27272A] dark:text-[#D4D4D8]',
  positive: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)]',
  negative: 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)]',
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
  const postedRuns = recordsInRange(data.productionRuns, range).filter((run) => run.status === 'posted');
  const production = (['winding', 'assembly'] as const).map((stage) => {
    const runs = postedRuns.filter((run) => run.stage === stage);
    return {
      stage,
      label: stage === 'winding' ? 'Motor winding' : 'Fan assembly',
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
    label: 'Finished fans',
    description: 'Fans accepted this period',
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
      description: 'Sales after the cost of fans sold',
      value: formatPKR(pnl.grossProfit, true),
      note: Math.abs(pnl.grossProfit) >= 100_000 ? formatPKR(pnl.grossProfit) : 'Sales after the cost of fans sold',
      icon: TrendingUp,
      action: () => navigate('finance', 'profit_loss'),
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
      action: () => navigate('finance', 'receivables_payables'),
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
      ['Cost of fans sold (PKR)', pnl.totalCogs],
      ['Gross profit (PKR)', pnl.grossProfit],
      ['Net stock movement (PKR)', netStockMovement],
      ['Current stock value (PKR)', stockValue],
      ['Fans made', fansMade],
    ].map(row => row.map(value => typeof value === 'string' ? '"' + value.replaceAll('"', '""') + '"' : value).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `gms-fans-summary-${rangeKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--erp-card-border)] pb-5">
        <h1 className="text-3xl font-semibold leading-none tracking-[-0.045em] sm:text-[2.8rem]">Factory overview</h1>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardDatePicker range={range} onChange={setDashboardRange} />
          {permissions.canViewAccountsCogs && <button type="button" className={secondaryBtnClass} onClick={exportSummary}>
            <Download className="size-4" aria-hidden="true" /> Export summary
          </button>}
        </div>
      </header>

      <div className={permissions.canViewAccountsCogs ? 'grid gap-3 min-[420px]:grid-cols-2 xl:grid-cols-4' : 'grid max-w-2xl gap-3 min-[420px]:grid-cols-2'}>
        {metrics.map((metric, index) => (
          <Card key={metric.label} interactive>
            <button type="button" onClick={metric.action} style={{ animationDelay: (index * 30) + "ms" }} className="group erp-metric flex min-h-36 w-full flex-col rounded-2xl p-4 text-left sm:p-5">
              <span className="flex w-full items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                  <metric.icon className="size-4 shrink-0 text-[#52525B] dark:text-[#A1A1AA]" aria-hidden="true" />
                  <span>{metric.label}</span>
                </span>
                <ArrowRight className="hidden size-3.5 shrink-0 text-[#62626B] group-hover:text-[var(--accent-ink)] dark:text-[#A1A1AA] sm:block" aria-hidden="true" />
              </span>
              <span className="mt-1 text-xs leading-snug text-[#62626B] dark:text-[#A1A1AA]">{metric.description}</span>
              <span className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="overflow-hidden text-[1.7rem] font-semibold leading-tight tracking-[-0.04em] tabular-nums sm:text-[2rem]">
                  <span className="erp-value-roll block" key={metric.value}>{metric.value}</span>
                </span>
                {metric.indicator && (
                  <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${indicatorColors[metric.indicator.tone]}`}>
                    {metric.indicator.icon && <metric.indicator.icon className="size-3 shrink-0" aria-hidden="true" />}
                    {metric.indicator.label}
                  </span>
                )}
              </span>
              <span className="mt-2 text-sm text-[#62626B] dark:text-[#A1A1AA]">{metric.note}</span>
            </button>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="erp-attention p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Needs attention</h2>
          {attention.length ? (
            <ul className="mt-2 divide-y divide-[var(--erp-card-border)]">
              {attention.map(({ label, detail, icon: Icon, action, critical }) => (
                <li key={label} className="min-w-0">
                  <button type="button" onClick={action} className="flex w-full items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-[#F7F7F9] dark:hover:bg-[#1C1D24]">
                    <Icon className={`size-5 shrink-0 ${critical ? 'text-[var(--erp-danger)]' : 'text-[var(--accent-ink)]'}`} aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-semibold">{label}</span>
                      <span className="block text-sm text-[#62626B] dark:text-[#A1A1AA]">{detail}</span>
                    </span>
                    <ArrowRight className="size-4 shrink-0" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-[#62626B] dark:text-[#A1A1AA]">Nothing needs your attention.</p>}
        </Card>

        <section aria-labelledby="quick-tasks" className="rounded-2xl border border-[var(--erp-card-border)] bg-[var(--erp-navigation)] p-4 sm:p-5">
          <h2 id="quick-tasks" className="mb-3 text-lg font-semibold">Quick tasks</h2>
          <div className="flex flex-wrap gap-2 [&>button]:min-h-11">
            <button type="button" className={secondaryBtnClass} onClick={() => navigate('catalog', 'items')}>
              <Package className="size-4" aria-hidden="true" /> Open item catalog
            </button>
            <button type="button" className={secondaryBtnClass} onClick={() => navigate('purchasing', 'goods_receipts')}>
              <Truck className="size-4" aria-hidden="true" /> Receive materials
            </button>
            <button type="button" className={secondaryBtnClass} onClick={() => navigate('production', 'motor_winding')}>
              <Factory className="size-4" aria-hidden="true" /> Record motor winding
            </button>
            <button type="button" className={secondaryBtnClass} onClick={() => navigate('production', 'fan_assembly')}>
              <Fan className="size-4" aria-hidden="true" /> Record fan assembly
            </button>
            <button type="button" className={secondaryBtnClass} onClick={() => setWalkthroughOpen(true)}>
              <CircleHelp className="size-4" aria-hidden="true" /> Try the sample workflow
            </button>
          </div>
        </section>
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <ActivityHeatmap rangeKey={rangeKey} months={activityMonths(data, postedRuns, range, permissions.canViewAccountsCogs)}
          canSeeSales={permissions.canViewAccountsCogs} previous={{ sales: priorPnl.netSales, production: priorOutput }} onOpenSales={salesAction} />
        <ProductionChart key={`production-${rangeKey}`} production={production} onOpen={productionAction} />
      </div>

    </div>
  );
}
