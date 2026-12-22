'use client';

import { useMemo, useState } from 'react';
import { useErp } from '@/lib/erp-store';
import { formatPKR, formatQty, getRolePermissions } from '@/lib/erp-engine';
import { factoryDate, shiftDate } from '@/lib/procurement';
import { dashboardRangeLabel, monthRange, type DashboardRange } from '@/lib/dashboard-data';
import {
  REPORT_CATEGORIES, REPORTS, balanceSide, partyLedger, reportById, reportCsv, reportsIn, runReport, type LedgerParty,
  type Cell, type CellFormat, type ReportAccess, type ReportCategory, type ReportCategoryId, type ReportColumn, type ReportDef, type ReportResult, type ReportRow, type Tone,
} from '@/lib/reports';
import type { SubPageId, UserRole } from '@/lib/erp-types';
import { DEFAULT_FACTORY_DETAILS } from '@/lib/erp-seed';
import { Card, EmptyState, PageHeader, RegisterSearch, StatusLabel, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { DashboardDatePicker } from './DashboardDatePicker';
import {
  ArrowLeft, ArrowLeftRight, Boxes, ChevronDown, ChevronRight, Download, Factory, Info, Landmark, Lock, Printer, TrendingUp, Truck, Users, Wallet,
  type LucideIcon,
} from '@/components/ui/icons';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<ReportCategoryId, LucideIcon> = {
  financial_reports: Landmark, sales_reports: TrendingUp, purchase_reports: Truck, expense_reports: Wallet,
  party_reports: ArrowLeftRight, inventory_reports: Boxes, production_reports: Factory, payroll_reports: Users,
};

const ACCESS_NOTE: Record<Exclude<ReportAccess, 'all'>, string> = {
  accounts: 'Owner and accounts only',
  payroll: 'Owner and accounts only',
  costs: 'Not available to dispatch',
};

function canOpen(report: ReportDef, role: UserRole) {
  const permissions = getRolePermissions(role);
  if (report.access === 'accounts') return permissions.canViewAccountsCogs;
  if (report.access === 'payroll') return permissions.canViewPayrollTotals;
  if (report.access === 'costs') return permissions.canViewUnitCosts;
  return true;
}

function useOpenReport() {
  const { navigate } = useErp();
  return (report: ReportDef) => report.page
    ? navigate('reports', report.page)
    : navigate('reports', report.category as SubPageId, { selectedId: report.id });
}

export function ReportsView() {
  const { route } = useErp();
  if (route.subpage === 'report_library') return <ReportLibrary />;
  const category = REPORT_CATEGORIES.find(entry => entry.id === route.subpage);
  if (!category) return null;
  const report = reportById(route.selectedId);
  if (report?.build && report.category === category.id) return <ReportViewer report={report} category={category} />;
  return <CategoryPage category={category} />;
}

/* ------------------------------------------------------------------ */
/* Library and category pages                                           */
/* ------------------------------------------------------------------ */

function ReportLibrary() {
  const { role, navigate } = useErp();
  const [query, setQuery] = useState('');
  const open = useOpenReport();
  const term = query.trim().toLowerCase();
  const found = term ? REPORTS.filter(report => `${report.title} ${report.summary}`.toLowerCase().includes(term)) : [];
  const available = REPORTS.filter(report => canOpen(report, role)).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Reports"
        subtitle={`${REPORTS.length} reports in ${REPORT_CATEGORIES.length} groups${available < REPORTS.length ? `, ${available} open to your role` : ''}. Pick a report, choose the dates, then print it or download it for Excel.`} />
      <div className="max-w-md">
        <RegisterSearch label="Search reports" placeholder="Search reports" value={query} onChange={setQuery} />
      </div>

      {term ? (
        <Card className="overflow-hidden">
          {found.length ? <ul className="divide-y divide-line">
            {found.map(report => <li key={report.id}><ReportRowButton report={report} onOpen={() => open(report)} showCategory /></li>)}
          </ul> : <EmptyState title="No report matches" description="Try a shorter word, such as sales, stock or pay." />}
        </Card>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {REPORT_CATEGORIES.map(category => {
            const Icon = CATEGORY_ICONS[category.id];
            const reports = reportsIn(category.id);
            return (
              <Card key={category.id} className="overflow-hidden">
                <div className="flex items-start gap-3 border-b border-line px-4 py-3.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent-ink"><Icon className="size-4" aria-hidden="true" /></span>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-[14px] font-semibold text-fg">{category.label}</h2>
                    <p className="text-[12.5px] leading-5 text-fg-3">{category.summary}</p>
                  </div>
                  <button type="button" onClick={() => navigate('reports', category.id as SubPageId)}
                    className="shrink-0 rounded-md px-1.5 py-1 text-[12.5px] font-medium text-accent-ink hover:bg-surface-3">
                    View all<span className="sr-only"> {category.label.toLowerCase()} reports</span>
                  </button>
                </div>
                <ul className="divide-y divide-line">
                  {reports.map(report => <li key={report.id}><ReportRowButton report={report} onOpen={() => open(report)} /></li>)}
                </ul>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ReportRowButton({ report, onOpen, showCategory }: { report: ReportDef; onOpen: () => void; showCategory?: boolean }) {
  const { role } = useErp();
  const allowed = canOpen(report, role);
  const category = REPORT_CATEGORIES.find(entry => entry.id === report.category)!;
  return (
    <button type="button" disabled={!allowed} onClick={onOpen}
      className="group flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors enabled:hover:bg-surface-2 disabled:cursor-not-allowed">
      <span className="min-w-0 flex-1">
        <span className={cn('block text-[13px] font-medium', allowed ? 'text-fg' : 'text-fg-3')}>
          {report.title}
          {showCategory && <span className="ml-2 text-[12px] font-normal text-fg-4">{category.label}</span>}
        </span>
        <span className="block truncate text-[12.5px] text-fg-3">{report.summary}</span>
      </span>
      {allowed ? <ChevronRight className="size-3.5 shrink-0 text-fg-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
        : <span className="flex shrink-0 items-center gap-1 text-[12px] text-fg-4"><Lock className="size-3.5" aria-hidden="true" />{ACCESS_NOTE[report.access as Exclude<ReportAccess, 'all'>]}</span>}
    </button>
  );
}

function CategoryPage({ category }: { category: ReportCategory }) {
  const { role } = useErp();
  const open = useOpenReport();
  const reports = reportsIn(category.id);
  const Icon = CATEGORY_ICONS[category.id];
  return (
    <div className="space-y-6">
      <PageHeader title={category.label + ' reports'} subtitle={category.summary + '.'} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {reports.map(report => {
          const allowed = canOpen(report, role);
          return (
            <button key={report.id} type="button" disabled={!allowed} onClick={() => open(report)}
              className="group flex min-h-28 flex-col rounded-xl border border-edge bg-surface p-4 text-left shadow-(--erp-card-shadow) transition-[box-shadow,border-color] duration-200 enabled:hover:border-line-strong enabled:hover:shadow-(--erp-card-shadow-hover) disabled:cursor-not-allowed disabled:opacity-70">
              <span className="flex items-center gap-2">
                <Icon className={cn('size-4 shrink-0', allowed ? 'text-accent' : 'text-fg-4')} aria-hidden="true" />
                <span className="min-w-0 flex-1 text-[14px] font-semibold text-fg">{report.title}</span>
                {allowed ? <ChevronRight className="size-3.5 shrink-0 text-fg-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                  : <Lock className="size-3.5 shrink-0 text-fg-4" aria-hidden="true" />}
              </span>
              <span className="mt-1.5 text-[12.5px] leading-5 text-fg-3">{report.summary}</span>
              <span className="mt-auto pt-3 text-[12px] text-fg-4">
                {!allowed ? ACCESS_NOTE[report.access as Exclude<ReportAccess, 'all'>]
                  : report.range === 'period' ? 'For a date range' : report.range === 'as_at' ? 'On a chosen date' : 'Current position'}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Report viewer                                                        */
/* ------------------------------------------------------------------ */

type PresetId = 'this_month' | 'last_month' | 'this_quarter' | 'fy_to_date' | 'last_fy' | 'custom';

function presetRange(id: Exclude<PresetId, 'custom'>, today: string): DashboardRange {
  const [year, month] = today.split('-').map(Number);
  const fyStart = month >= 7 ? year : year - 1;
  if (id === 'this_month') return { start: today.slice(0, 7) + '-01', end: today };
  if (id === 'last_month') return monthRange(shiftDate(today.slice(0, 7) + '-01', -1).slice(0, 7));
  if (id === 'this_quarter') {
    const first = Math.floor((month - 1) / 3) * 3 + 1;
    return { start: `${year}-${String(first).padStart(2, '0')}-01`, end: today };
  }
  if (id === 'last_fy') return { start: `${fyStart - 1}-07-01`, end: `${fyStart}-06-30` };
  return { start: `${fyStart}-07-01`, end: today };
}

const PRESETS: { value: Exclude<PresetId, 'custom'>; label: string }[] = [
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'this_quarter', label: 'This quarter' },
  { value: 'fy_to_date', label: 'This financial year' },
  { value: 'last_fy', label: 'Last financial year' },
];

/** The chosen dates carry over when moving between reports. */
let remembered: { preset: PresetId; range?: DashboardRange; asAt?: string } = { preset: 'fy_to_date' };

function ReportViewer({ report, category }: { report: ReportDef; category: ReportCategory }) {
  const { data, role, navigate, route } = useErp();
  const today = factoryDate();
  const ledger = report.id === 'party_ledger';
  const [party, setParty] = useState<LedgerParty | undefined>(() => {
    const [kind, id] = (route.filter ?? '').split(':');
    if ((kind === 'customer' || kind === 'supplier') && id) return { kind, id };
    return data.dealers[0] ? { kind: 'customer', id: data.dealers[0].id } : undefined;
  });
  const partyOptions = (kind: LedgerParty['kind']) => (kind === 'customer' ? data.dealers : data.suppliers)
    .map(entry => ({ value: entry.id, label: entry.name, detail: entry.code + ' · ' + entry.city }));
  const [preset, setPreset] = useState<PresetId>(remembered.preset);
  const [custom, setCustom] = useState<DashboardRange | undefined>(remembered.range);
  const [asAt, setAsAt] = useState(remembered.asAt ?? today);
  const range = preset === 'custom' && custom ? custom : presetRange(preset === 'custom' ? 'fy_to_date' : preset, today);
  const start = report.range === 'period' ? range.start : '0001-01-01';
  const end = report.range === 'period' ? range.end : report.range === 'as_at' ? asAt : today;
  const allowed = canOpen(report, role);
  const result = useMemo(() => (allowed ? runReport(report, { data, start, end, today, party: ledger ? party : undefined }) : undefined),
    [allowed, report, data, start, end, today, ledger, party]);

  function choosePreset(value: string) {
    const next = value as Exclude<PresetId, 'custom'>;
    setPreset(next);
    remembered = { ...remembered, preset: next };
  }
  function chooseRange(value: DashboardRange) {
    setPreset('custom');
    setCustom(value);
    remembered = { ...remembered, preset: 'custom', range: value };
  }
  function chooseDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    setAsAt(value);
    remembered = { ...remembered, asAt: value };
  }
  const periodLabel = report.range === 'period' ? dashboardRangeLabel(range) : report.range === 'as_at' ? 'As at ' + asAt : 'Position on ' + today;

  function download() {
    if (!result) return;
    const csv = reportCsv(result);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `${report.id}${ledger && party ? '-' + party.id : ''}-${report.range === 'period' ? start + '_to_' + end : end}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  return (
    <div className="space-y-5">
      <button type="button" onClick={() => navigate('reports', category.id as SubPageId)}
        className="-ml-1 inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-[13px] text-fg-3 transition-colors hover:text-fg print:hidden">
        <ArrowLeft className="size-3.5" aria-hidden="true" /> {category.label} reports
      </button>
      <div className={cn(ledger && 'print:hidden')}><PageHeader title={report.title} subtitle={report.summary + '.'}
        actions={allowed && <div className="flex flex-wrap items-center gap-2 print:hidden">
          {ledger && <>
            <div role="group" aria-label="Party type" className="flex h-9 rounded-lg border border-edge bg-surface-2 p-0.5">
              {(['customer', 'supplier'] as const).map(kind => (
                <button key={kind} type="button" aria-pressed={party?.kind === kind}
                  onClick={() => { const first = partyOptions(kind)[0]; setParty(first ? { kind, id: first.value } : undefined); }}
                  className={cn('rounded-md px-3 text-[13px] font-medium transition-colors', party?.kind === kind ? 'bg-surface text-fg shadow-(--erp-card-shadow)' : 'text-fg-3 hover:text-fg')}>
                  {kind === 'customer' ? 'Customer' : 'Supplier'}
                </button>
              ))}
            </div>
            <SearchableDropdown aria-label={party?.kind === 'supplier' ? 'Supplier' : 'Customer'} className="w-60" value={party?.id ?? ''}
              placeholder={party?.kind === 'supplier' ? 'Choose a supplier' : 'Choose a customer'} searchable
              options={partyOptions(party?.kind ?? 'customer')} onChange={id => setParty({ kind: party?.kind ?? 'customer', id })} />
          </>}
          {report.range === 'period' && <>
            <SearchableDropdown aria-label="Report period" className="w-44" value={preset === 'custom' ? '' : preset}
              placeholder="Custom dates" options={PRESETS} onChange={choosePreset} />
            <DashboardDatePicker range={range} onChange={chooseRange} label="Report dates" />
          </>}
          {report.range === 'as_at' && <label className="flex items-center gap-2 text-[13px] text-fg-3">
            As at
            <input type="date" value={asAt} max={today} onChange={event => chooseDate(event.target.value)} className={cn(inputClass, 'h-9 w-40')} />
          </label>}
          <button type="button" className={secondaryBtnClass} onClick={download} disabled={!result?.rows.length}>
            <Download className="size-4" aria-hidden="true" /> Download CSV
          </button>
          <button type="button" className={secondaryBtnClass} onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" /> Print
          </button>
        </div>} /></div>

      {!allowed ? (
        <Card><EmptyState title="This report is restricted" description={`${ACCESS_NOTE[report.access as Exclude<ReportAccess, 'all'>]}. Switch to an owner or accounts role to open it.`} /></Card>
      ) : ledger ? (party ? <PartyLedgerDocument party={party} start={start} end={end} today={today} />
        : <Card><EmptyState title="No customers or suppliers yet" description="Add one in Master data to see its ledger." /></Card>)
      : result && <ReportBody result={result} periodLabel={periodLabel} />}
    </div>
  );
}

const STAT_TONE: Record<Tone, string> = { danger: 'text-danger', warning: 'text-warning', success: 'text-success' };

function formatStat(value: number | string, format?: CellFormat) {
  if (typeof value === 'string') return value;
  if (format === 'money') return formatPKR(Math.abs(value) >= 1000 ? Math.round(value) : value);
  if (format === 'pct') return value.toLocaleString('en-PK', { maximumFractionDigits: 1 }) + '%';
  return value.toLocaleString('en-PK');
}

function ReportBody({ result, periodLabel }: { result: ReportResult; periodLabel: string }) {
  return (
    <div className="space-y-5">
      <p className="hidden text-[13px] text-fg-3 print:block">{periodLabel}</p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {result.stats.map(stat => (
          <Card key={stat.label} className="min-w-0 p-4">
            <p className="truncate text-[12.5px] text-fg-3">{stat.label}</p>
            <p className={cn('mt-1 truncate text-[19px] font-semibold tabular-nums tracking-[-0.01em] text-fg', stat.tone && STAT_TONE[stat.tone])}>
              {formatStat(stat.value, stat.format)}
            </p>
            {stat.detail && <p className="mt-0.5 truncate text-[12px] text-fg-4">{stat.detail}</p>}
          </Card>
        ))}
      </div>
      {result.chart && result.rows.length > 1 && <BarChart result={result} />}
      <ReportTable result={result} periodLabel={periodLabel} />
      {result.note && <p className="flex items-start gap-2 text-[12.5px] leading-5 text-fg-3">
        <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />{result.note}
      </p>}
    </div>
  );
}

function BarChart({ result }: { result: ReportResult }) {
  const chart = result.chart!;
  const values = result.rows.map(row => Number(row.values[chart.valueKey] ?? 0));
  const max = Math.max(1, ...values);
  return (
    <Card className="p-4" >
      <div aria-hidden="true" className="flex h-44 items-end gap-1.5 sm:gap-3">
        {result.rows.map((row, index) => (
          <div key={row.id} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5">
            <span className="hidden truncate text-[11px] tabular-nums text-fg-3 sm:block">{formatPKR(values[index], true).replace('PKR ', '')}</span>
            <div className="w-full max-w-12 rounded-t-md bg-accent/80 transition-[height] duration-300" style={{ height: `${Math.max(values[index] > 0 ? 2 : 0, values[index] / max * 100)}%` }}
              title={`${row.values[chart.labelKey]}: ${chart.format === 'money' ? formatPKR(values[index]) : values[index]}`} />
            <span className="w-full truncate text-center text-[11px] text-fg-3">{String(row.values[chart.labelKey]).replace(/ \d{4}$/, '')}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

const STATUS_LABELS: Record<string, string> = {
  paid: 'Paid', partial: 'Part paid', unpaid: 'Unpaid', overdue: 'Overdue', open: 'Open', partially_received: 'Part received',
  ready_to_ship: 'Ready to ship', dispatched: 'On the road', delivered: 'Delivered', matched: 'OK', variance_review: 'Review',
  pending: 'Pending', reversed: 'Reversed', low_stock: 'Low stock', out_of_stock: 'Out of stock',
};

const numeric = (format?: CellFormat) => format === 'money' || format === 'qty' || format === 'count' || format === 'pct' || format === 'days';

function money(value: number) {
  return value.toLocaleString('en-PK', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 });
}

function CellValue({ column, row, value }: { column: ReportColumn; row?: ReportRow; value: Cell }) {
  if (value === '') return null;
  if (value === null || value === undefined) return <span className="text-fg-4">—</span>;
  if (typeof value === 'number') {
    if (column.format === 'money') return <span className={cn(value < 0 && 'text-danger')}>{money(value)}</span>;
    if (column.format === 'qty') return <>{formatQty(value, column.unitKey ? String(row?.values[column.unitKey] ?? '') : undefined)}</>;
    if (column.format === 'pct') {
      const text = value.toLocaleString('en-PK', { maximumFractionDigits: 1 }) + '%';
      if (!column.bar) return <>{value > 0 && column.key === 'change' ? '+' : ''}{text}</>;
      return <span className="inline-flex items-center justify-end gap-2">
        <span aria-hidden="true" className="hidden h-1.5 w-14 overflow-hidden rounded-full bg-surface-3 sm:block">
          <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
        </span>{text}
      </span>;
    }
    if (column.format === 'days') return <>{value.toLocaleString('en-PK')} {value === 1 ? 'day' : 'days'}</>;
    return <>{value.toLocaleString('en-PK')}</>;
  }
  if (column.format === 'status') return <StatusLabel status={value} label={STATUS_LABELS[value]} />;
  return <>{value}</>;
}

const TONE_DOT: Record<Tone, string> = { danger: 'bg-danger', warning: 'bg-warning', success: 'bg-success' };

function ReportTable({ result, periodLabel }: { result: ReportResult; periodLabel: string }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const grouped = result.rows.some(row => row.kind);
  const term = query.trim().toLowerCase();
  const rows = useMemo(() => {
    let list = term ? result.rows.filter(row => row.kind || Object.values(row.values).some(value => String(value ?? '').toLowerCase().includes(term))) : result.rows;
    if (sort && !grouped) {
      const column = result.columns.find(entry => entry.key === sort.key);
      list = [...list].sort((a, b) => {
        const left = a.values[sort.key];
        const right = b.values[sort.key];
        if (left === null || left === undefined) return 1;
        if (right === null || right === undefined) return -1;
        return (numeric(column?.format) ? Number(left) - Number(right) : String(left).localeCompare(String(right))) * sort.dir;
      });
    }
    return list;
  }, [grouped, result, sort, term]);
  const hasMoney = result.columns.some(column => column.format === 'money');

  if (!result.rows.length) {
    return <Card><EmptyState title="Nothing to show" description={result.empty ?? 'No records for these dates.'} /></Card>;
  }

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="text-[12.5px] text-fg-3">
          {periodLabel} · {term ? `${rows.filter(row => !row.kind).length} of ` : ''}{result.rows.filter(row => !row.kind).length === 1 ? '1 row' : result.rows.filter(row => !row.kind).length + ' rows'}{hasMoney ? ' · amounts in PKR' : ''}
        </p>
        {result.rows.length > 8 && !grouped && <div className="w-full sm:w-auto print:hidden">
          <RegisterSearch label="Filter rows" placeholder="Filter rows" value={query} onChange={setQuery} />
        </div>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-max text-[13px]">
          <thead>
            <tr className="border-b border-line bg-surface-2 text-left text-[12px] text-fg-3">
              {result.columns.map(column => {
                const active = sort?.key === column.key;
                const right = numeric(column.format);
                return (
                  <th key={column.key} scope="col" aria-sort={active ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}
                    className={cn('whitespace-nowrap px-3.5 py-2.5 font-medium', right && 'text-right')}>
                    {grouped ? column.label : (
                      <button type="button" onClick={() => setSort(active ? (sort.dir === -1 ? { key: column.key, dir: 1 } : null) : { key: column.key, dir: right ? -1 : 1 })}
                        className={cn('inline-flex items-center gap-1 rounded hover:text-fg', right && 'flex-row-reverse', active && 'text-fg')}>
                        {column.label}
                        <ChevronDown aria-hidden="true" className={cn('size-3 transition-[opacity,rotate]', active ? 'opacity-100' : 'opacity-0', active && sort.dir === 1 && 'rotate-180')} />
                      </button>
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => {
              if (row.kind === 'group') {
                return <tr key={row.id} className="border-b border-line bg-surface-2/60">
                  <th scope="rowgroup" colSpan={result.columns.length} className="px-3.5 py-2 text-left text-[12.5px] font-semibold text-fg">{row.values.account}</th>
                </tr>;
              }
              return (
                <tr key={row.id} className={cn('border-b border-line last:border-b-0', row.kind === 'subtotal' ? 'font-semibold text-fg' : 'hover:bg-surface-2/60')}>
                  {result.columns.map((column, index) => (
                    <td key={column.key} className={cn('px-3.5 py-2.5 align-middle', numeric(column.format) && 'text-right tabular-nums whitespace-nowrap',
                      column.muted ? 'text-fg-3' : 'text-fg', column.format === 'text' || !column.format ? 'max-w-72' : '')}>
                      {index === 0 && row.tone ? <span className="inline-flex items-center gap-2">
                        <span className={cn('size-1.5 shrink-0 rounded-full', TONE_DOT[row.tone])} aria-hidden="true" />
                        <CellValue column={column} row={row} value={row.values[column.key] ?? null} />
                      </span> : <CellValue column={column} row={row} value={row.values[column.key] ?? null} />}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
          {result.totals && !term && (
            <tfoot>
              <tr className="border-t-2 border-line-strong bg-surface-2 font-semibold text-fg">
                {result.columns.map((column, index) => (
                  <td key={column.key} className={cn('px-3.5 py-2.5', numeric(column.format) && 'text-right tabular-nums whitespace-nowrap')}>
                    {index === 0 ? 'Total' : result.totals?.[column.key] !== undefined ? <CellValue column={column} value={result.totals[column.key]} /> : null}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Party ledger document                                                */
/* ------------------------------------------------------------------ */

const longDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const docDate = (date: string) => longDate.format(new Date(date + 'T00:00:00Z'));

function PartyLedgerDocument({ party, start, end, today }: { party: LedgerParty; start: string; end: string; today: string }) {
  const { data } = useErp();
  const company = data.factoryDetails ?? DEFAULT_FACTORY_DETAILS;
  const record = party.kind === 'customer' ? data.dealers.find(entry => entry.id === party.id) : data.suppliers.find(entry => entry.id === party.id);
  const ledger = useMemo(() => partyLedger(data, party, start, end), [data, party, start, end]);
  if (!record) return <Card><EmptyState title="Party not found" description="Choose another customer or supplier." /></Card>;
  const side = (balance: number) => balanceSide(party.kind, balance);
  const amount = (value: number) => (value ? money(value) : '');
  const balanceText = (value: number) => <>{money(Math.abs(value))}<span className="ml-1 inline-block w-5 text-left text-[11px] font-medium text-fg-3">{side(value)}</span></>;
  const closingSide = side(ledger.closing);
  const firm = company.name.replace(/\.$/, '');
  const owes = !closingSide ? 'The account is settled.'
    : (closingSide === 'Dr') === (party.kind === 'customer')
      ? party.kind === 'customer' ? `${record.name} owes ${firm}.` : `${firm} owes ${record.name}.`
      : party.kind === 'customer' ? `${firm} holds an advance from ${record.name}.` : `${firm} has paid ${record.name} in advance.`;
  const details = (text: string) => text.split(' · ').map((part, index) => <span key={index}>
    {index > 0 && <span className="text-fg-4"> · </span>}<span className={cn(index > 0 && 'whitespace-nowrap')}>{part}</span>
  </span>);
  const th = 'border border-line-strong px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-[0.04em] text-fg-3 print:border-[#9ca3af] print:px-1.5 print:py-1 print:text-[9.5px]';
  const td = 'border border-line-strong px-2.5 py-1 align-top leading-5 print:border-[#9ca3af] print:px-1.5 print:py-0.5 print:leading-4';

  return (
    <article aria-label={'Ledger of ' + record.name}
      className="rounded-xl border border-edge bg-surface px-4 py-5 shadow-(--erp-card-shadow) sm:px-7 sm:py-7 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-fg">{company.name}</p>
          <p className="mt-0.5 max-w-sm text-[12.5px] leading-5 text-fg-3">{company.address}</p>
        </div>
        <div className="sm:text-right">
          <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-fg">Party ledger</h2>
          <p className="mt-0.5 text-[12.5px] text-fg-3">{docDate(start)} – {docDate(end)}</p>
        </div>
      </header>

      <div className="mt-5 grid gap-4 border-y border-line py-4 sm:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-fg-3">{party.kind === 'customer' ? 'Customer' : 'Supplier'}</p>
          <p className="mt-1 text-[16px] font-semibold text-fg">{record.name}</p>
          <p className="mt-0.5 text-[12.5px] text-fg-3">{[record.code, record.city, record.phone].filter(Boolean).join(' · ')}</p>
        </div>
        <dl className="text-[12.5px] sm:min-w-72">
          {[['Opening balance', balanceText(ledger.opening)], ['Total debit', <>{money(ledger.debit)}<span className="ml-1 inline-block w-5" /></>],
            ['Total credit', <>{money(ledger.credit)}<span className="ml-1 inline-block w-5" /></>]].map(([label, value]) => (
            <div key={String(label)} className="flex justify-between gap-8 py-1"><dt className="text-fg-3">{label}</dt><dd className="tabular-nums text-fg">{value}</dd></div>
          ))}
          <div className="mt-1 flex justify-between gap-8 border-t border-line pt-2 font-semibold text-fg">
            <dt>Closing balance</dt><dd className="tabular-nums">{balanceText(ledger.closing)}</dd>
          </div>
        </dl>
      </div>

      <div className="-mx-4 mt-4 overflow-x-auto px-4 pb-px sm:mx-0 sm:px-0">
        <table className="w-full min-w-[680px] border-collapse border border-line-strong text-[12.5px] print:min-w-0 print:text-[10.5px]">
          <thead>
            <tr className="bg-surface-2 text-left print:bg-[#f3f4f6]">
              <th scope="col" className={cn(th, '')}>Date</th>
              <th scope="col" className={cn(th)}>Ref no.</th>
              <th scope="col" className={th}>Details</th>
              <th scope="col" className={cn(th, 'text-right')}>Debit</th>
              <th scope="col" className={cn(th, 'text-right')}>Credit</th>
              <th scope="col" className={cn(th, 'text-right')}>Balance</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            <tr>
              <td className={cn(td, 'whitespace-nowrap text-fg-3')}>{docDate(start)}</td>
              <td className={td} />
              <td className={cn(td, 'text-fg-3')}>Opening balance</td>
              <td className={td} /><td className={td} />
              <td className={cn(td, 'text-right whitespace-nowrap text-fg')}>{balanceText(ledger.opening)}</td>
            </tr>
            {ledger.lines.map(line => (
              <tr key={line.id} className="break-inside-avoid">
                <td className={cn(td, 'whitespace-nowrap text-fg-2')}>{docDate(line.date)}</td>
                <td className={cn(td, 'whitespace-nowrap font-mono text-[11.5px] text-fg-2 print:text-[9.5px]')}>{line.reference}</td>
                <td className={cn(td, 'w-full min-w-52 text-fg print:min-w-0')}>{details(line.details)}</td>
                <td className={cn(td, 'text-right whitespace-nowrap text-fg')}>{amount(line.debit)}</td>
                <td className={cn(td, 'text-right whitespace-nowrap text-fg')}>{amount(line.credit)}</td>
                <td className={cn(td, 'text-right whitespace-nowrap text-fg')}>{balanceText(line.balance)}</td>
              </tr>
            ))}
            {!ledger.lines.length && <tr>
              <td colSpan={6} className="border border-line-strong py-8 text-center text-[13px] text-fg-3">No transactions in this period.</td>
            </tr>}
          </tbody>
          <tfoot className="tabular-nums">
            <tr className="bg-surface-2 font-semibold text-fg print:bg-[#f3f4f6]">
              <td className={cn(td, '')} colSpan={3}>Totals</td>
              <td className={cn(td, 'text-right whitespace-nowrap')}>{money(ledger.debit)}</td>
              <td className={cn(td, 'text-right whitespace-nowrap')}>{money(ledger.credit)}</td>
              <td className={cn(td, 'text-right whitespace-nowrap')}>{balanceText(ledger.closing)}</td>
            </tr>
          </tfoot>
        </table>
      </div>

      <footer className="mt-4 flex flex-col gap-2 text-[12px] leading-5 text-fg-3 sm:flex-row sm:justify-between">
        <p><span className="font-medium text-fg">Closing balance {formatPKR(Math.abs(ledger.closing))}{closingSide ? ' ' + closingSide : ''}.</span> {owes}</p>
        <p className="shrink-0">Amounts in PKR · Printed {docDate(today)}</p>
      </footer>
    </article>
  );
}
