'use client';

import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { CalendarDays, X } from '@/components/ui/icons';
import { secondaryBtnClass } from '@/components/ui/Primitives';
import { RangeDialog } from '@/components/views/DashboardDatePicker';
import { dashboardRangeLabel, monthRange, type DashboardRange } from '@/lib/dashboard-data';
import { factoryDate } from '@/lib/procurement';
import { cn } from '@/lib/utils';

/** A list's date filter: a range of dates, or null for every entry. */
export type ListPeriod = DashboardRange | null;

export const thisMonth = (): DashboardRange => monthRange(factoryDate().slice(0, 7));
export const inPeriod = (date: string | undefined, period: ListPeriod) => !period || (!!date && date >= period.start && date <= period.end);
export const periodLabel = (period: ListPeriod) => period ? dashboardRangeLabel(period) : 'All dates';

// Each list remembers its period while the app is open, so leaving a page and coming back keeps the choice.
const periods = new Map<string, ListPeriod>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const DEFAULT: unique symbol = Symbol('default');

/** The period a list shows, and a setter. Lists open on the current month unless `opens` says all dates. */
export function useListPeriod(key: string, opens: 'month' | 'all' = 'month'): [ListPeriod, (period: ListPeriod) => void] {
  const stored = useSyncExternalStore<ListPeriod | typeof DEFAULT>(subscribe, () => periods.has(key) ? periods.get(key)! : DEFAULT, () => DEFAULT);
  const [initial] = useState<ListPeriod>(() => opens === 'all' ? null : thisMonth());
  const period = stored === DEFAULT ? initial : stored;
  return [period, next => setListPeriod(key, next)];
}

/** Sets another list's period, e.g. when a summary card opens that list for this month. */
export function setListPeriod(key: string, period: ListPeriod) {
  periods.set(key, period);
  listeners.forEach(listener => listener());
}

/** The date button: a year, a month, one day, a from–to range, or all dates. */
export function PeriodButton({ period, onChange, label = 'Dates', className }: {
  period: ListPeriod; onChange: (period: ListPeriod) => void; label?: string; className?: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <span className={cn('inline-flex shrink-0 items-stretch', className)}>
      <button type="button" aria-haspopup="dialog" aria-label={label + ': ' + periodLabel(period)} onClick={() => setOpen(true)}
        className={cn(secondaryBtnClass, 'h-8 min-h-8 whitespace-nowrap', period && 'rounded-r-none border-r-0')}>
        <CalendarDays className="size-4" aria-hidden="true" />{periodLabel(period)}
      </button>
      {period && <button type="button" aria-label="Show all dates" title="Show all dates" onClick={() => onChange(null)}
        className={cn(secondaryBtnClass, 'h-8 min-h-8 w-8 rounded-l-none px-0 text-fg-3 hover:text-fg')}><X className="size-3.5" aria-hidden="true" /></button>}
    </span>
    {open && <RangeDialog title={label} initial={period ?? thisMonth()} onClose={() => setOpen(false)}
      onApply={value => { onChange(value); setOpen(false); }} onAll={() => { onChange(null); setOpen(false); }} />}
  </>;
}

/** Says how many entries the period leaves out, so nothing older is hidden without notice. */
export function PeriodNote({ period, hidden, noun = 'entry', onShowAll, className }: {
  period: ListPeriod; hidden: number; noun?: string; onShowAll: () => void; className?: string;
}) {
  if (!period || hidden <= 0) return null;
  const plural = hidden === 1 ? noun : noun.endsWith('y') ? noun.slice(0, -1) + 'ies' : /(ch|sh|s|x)$/.test(noun) ? noun + 'es' : noun + 's';
  return <p className={cn('text-xs text-fg-3', className)}>
    Showing {periodLabel(period)}. {hidden} {plural} {hidden === 1 ? 'is' : 'are'} outside these dates.{' '}
    <button type="button" className="font-medium text-accent-ink underline-offset-2 hover:underline" onClick={onShowAll}>Show all dates</button>
  </p>;
}

/** Splits a list by the period: what to show and how many were left out. */
export function filterByPeriod<T>(rows: T[], period: ListPeriod, date: (row: T) => string | undefined) {
  const shown = period ? rows.filter(row => inPeriod(date(row), period)) : rows;
  return { shown, hidden: rows.length - shown.length };
}

/** The right end of a register toolbar: the date button, then the search box. */
export function ListTools({ period, onPeriod, label, children }: {
  period: ListPeriod; onPeriod: (period: ListPeriod) => void; label?: string; children?: ReactNode;
}) {
  return <div className="flex w-full min-w-0 items-center gap-2 sm:ml-auto sm:w-auto">
    <PeriodButton period={period} onChange={onPeriod} label={label} />
    {children && <div className="min-w-0 flex-1 sm:flex-none [&>div]:sm:w-64">{children}</div>}
  </div>;
}
