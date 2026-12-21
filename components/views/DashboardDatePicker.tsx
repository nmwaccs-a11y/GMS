'use client';

import { useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Modal, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupText } from '@/components/liquid-glass';
import { PrimaryButton } from '@/components/ui/Glass';
import { dashboardRangeLabel, monthRange, type DashboardRange } from '@/lib/dashboard-data';
import { shiftDate } from '@/lib/procurement';
import { cn } from '@/lib/utils';
import styles from './DashboardCharts.module.css';

const months = Array.from({ length: 12 }, (_, index) => {
  const date = new Date(Date.UTC(2026, index, 1));
  return {
    id: String(index + 1).padStart(2, '0'),
    short: new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' }).format(date),
    name: new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(date),
  };
});
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });
type Selection = { range: DashboardRange; pickingEnd: boolean };

function yearRange(year: string): DashboardRange {
  return { start: year + '-01-01', end: year + '-12-31' };
}

export function DashboardDatePicker({ range, onChange, label = 'Dashboard date range' }: {
  range: DashboardRange; onChange: (range: DashboardRange) => void; label?: string;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" aria-haspopup="dialog" aria-label={label + ', ' + dashboardRangeLabel(range)}
      className={secondaryBtnClass} onClick={() => setOpen(true)}>
      <CalendarDays className="size-4" aria-hidden="true" /> {dashboardRangeLabel(range)}
    </button>
    {open && <RangeDialog initial={range} onClose={() => setOpen(false)} onApply={value => { onChange(value); setOpen(false); }} />}
  </>;
}

export function RangeDialog({ initial, onClose, onApply, title = 'Dashboard date range', onAll }: {
  initial: DashboardRange; onClose: () => void; onApply: (range: DashboardRange) => void;
  title?: string;
  /** Offers "All dates", for lists that can show every entry. */
  onAll?: () => void;
}) {
  const [month, setMonth] = useState(initial.start.slice(0, 7));
  const [showDays, setShowDays] = useState(false);
  const [selection, setSelection] = useState<Selection>({ range: initial, pickingEnd: false });
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const year = month.slice(0, 4);
  const monthNumber = Number(month.slice(5));
  const monthLabel = dashboardRangeLabel(monthRange(month));
  const fullYearSelected = selection.range.start === year + '-01-01' && selection.range.end === year + '-12-31';

  function chooseYear(value: string) {
    setSelection({ range: yearRange(value), pickingEnd: false });
    setShowDays(false);
  }

  function changeYear(step: number) {
    const next = Number(year) + step;
    if (next < 1 || next > 9999) return;
    const value = String(next).padStart(4, '0');
    setMonth(value + month.slice(4));
    if (!selection.pickingEnd) chooseYear(value);
  }

  function chooseMonth(value: string) {
    setMonth(value);
    setShowDays(true);
    if (!selection.pickingEnd) setSelection({ range: monthRange(value), pickingEnd: false });
  }

  function changeMonth(step: -1 | 1) {
    if ((step === -1 && month === '0001-01') || (step === 1 && month === '9999-12')) return;
    const shown = monthRange(month);
    const value = (step === -1 ? shiftDate(shown.start, -1) : shiftDate(shown.end, 1)).slice(0, 7);
    setMonth(value);
    if (!selection.pickingEnd && selection.range.start === shown.start && selection.range.end === shown.end) {
      setSelection({ range: monthRange(value), pickingEnd: false });
    }
  }

  function chooseDay(date: string) {
    setSelection(previous => {
      if (!previous.pickingEnd) return { range: { start: date, end: date }, pickingEnd: true };
      const start = previous.range.start;
      return { range: date < start ? { start: date, end: start } : { start, end: date }, pickingEnd: false };
    });
  }

  return <Modal open compact title={title} subtitle="Choose a year, a month, one day, or a from–to range on the calendar." onClose={onClose}
    footer={<div className="flex flex-wrap items-center justify-between gap-3">
      <div role="status" className="min-w-0">
        <p className="text-xs text-fg-3 dark:text-fg-3">Selected</p>
        <p className="text-sm font-semibold">{dashboardRangeLabel(selection.range)}</p>
      </div>
      <div className="ml-auto flex flex-wrap justify-end gap-2">
        {onAll ? <button type="button" className={secondaryBtnClass} onClick={onAll}>All dates</button>
          : <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>}
        <PrimaryButton type="button" onClick={() => onApply(selection.range)}>Apply dates</PrimaryButton>
      </div>
    </div>}>
    <div className="space-y-4">
      <div className="flex touch-pan-y items-center justify-between gap-3 "
        onTouchStart={event => { const touch = event.touches[0]; touchStart.current = { x: touch.clientX, y: touch.clientY }; }}
        onTouchCancel={() => { touchStart.current = null; }}
        onTouchEnd={event => {
          const start = touchStart.current;
          touchStart.current = null;
          const touch = event.changedTouches[0];
          if (start && Math.abs(touch.clientX - start.x) > 45 && Math.abs(touch.clientY - start.y) < 35) {
            event.preventDefault();
            changeYear(touch.clientX < start.x ? 1 : -1);
          }
        }}>
        <GlassButtonGroup aria-label="Year" className="w-full bg-surface [&>*]:flex-1">
          <GlassButtonGroupItem aria-label="Previous year" disabled={year === '0001'} onClick={() => changeYear(-1)}><ChevronLeft aria-hidden="true" /></GlassButtonGroupItem>
          <GlassButtonGroupItem className="text-base tabular-nums" aria-label={'Select whole year ' + year} onClick={() => chooseYear(year)}>{year}</GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Next year" disabled={year === '9999'} onClick={() => changeYear(1)}><ChevronRight aria-hidden="true" /></GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
      {showDays ? <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={secondaryBtnClass} onClick={() => setShowDays(false)}>Choose month</button>
          <GlassButtonGroup aria-label="Month" size="sm" className="bg-surface">
            <GlassButtonGroupItem aria-label="Previous month" disabled={month === '0001-01'} onClick={() => changeMonth(-1)}><ChevronLeft aria-hidden="true" /></GlassButtonGroupItem>
            <GlassButtonGroupText className="min-w-27 justify-center" aria-live="polite">{monthLabel}</GlassButtonGroupText>
            <GlassButtonGroupItem aria-label="Next month" disabled={month === '9999-12'} onClick={() => changeMonth(1)}><ChevronRight aria-hidden="true" /></GlassButtonGroupItem>
          </GlassButtonGroup>
        </div>
        <DayCalendar key={month} month={month} label={monthLabel} selection={selection} onChange={chooseDay} />
        <p className="text-xs text-fg-3 dark:text-fg-3">{selection.pickingEnd
          ? 'Apply for this day, or choose a second day to complete the range.'
          : 'Apply for the selected period, or choose a day to start a new range.'}</p>
      </> : <>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Months</h3>
          <button type="button" className={fullYearSelected ? primaryBtnClass : secondaryBtnClass}
            aria-pressed={fullYearSelected} onClick={() => chooseYear(year)}>Whole year</button>
        </div>
        <div key={year} className={cn('grid grid-cols-3 gap-2 sm:grid-cols-4', styles.pickerEnter)}>
          {months.map(({ id, short, name }) => {
            const value = year + '-' + id;
            const candidate = monthRange(value);
            const selected = selection.range.start === candidate.start && selection.range.end === candidate.end;
            return <button key={id} type="button" aria-label={name + ' ' + year} aria-pressed={selected}
              className={cn(selected ? primaryBtnClass : secondaryBtnClass, 'min-h-10 px-2')} onClick={() => chooseMonth(value)}>{short}</button>;
          })}
        </div>
        {selection.pickingEnd && <p className="text-xs text-fg-3 dark:text-fg-3">Choose a month for the end date, or apply for the selected day.</p>}
      </>}
    </div>
  </Modal>;
}

function DayCalendar({ month, label, selection, onChange }: { month: string; label: string; selection: Selection; onChange: (date: string) => void }) {
  const { start, end } = monthRange(month);
  const [focused, setFocused] = useState(selection.range.start.startsWith(month + '-') ? selection.range.start : start);
  const grid = useRef<HTMLDivElement>(null);
  const offset = (new Date(start).getUTCDay() + 6) % 7;
  const days = Number(end.slice(-2));

  return <div role="group" aria-label={label + ' days'} ref={grid} className={cn('grid grid-cols-7 gap-1 text-center', styles.pickerEnter)}>
    {weekdays.map(day => <span key={day} aria-hidden="true" className="pb-1 text-xs text-fg-3 dark:text-fg-3">{day}</span>)}
    {Array.from({ length: offset }, (_, index) => <span key={'empty-' + index} aria-hidden="true" />)}
    {Array.from({ length: days }, (_, index) => {
      const date = month + '-' + String(index + 1).padStart(2, '0');
      const boundary = date === selection.range.start || date === selection.range.end;
      const included = date >= selection.range.start && date <= selection.range.end;
      return <button key={date} type="button" data-picker-day={date} aria-label={fullDate.format(new Date(date))} aria-pressed={included}
        tabIndex={date === focused ? 0 : -1} onFocus={() => setFocused(date)} onClick={() => onChange(date)}
        onKeyDown={event => {
          const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
          if (step === undefined) return;
          event.preventDefault();
          grid.current?.querySelector<HTMLButtonElement>('[data-picker-day="' + shiftDate(date, step) + '"]')?.focus();
        }}
        className={cn('grid h-9 place-items-center rounded-md text-sm font-medium tabular-nums transition-colors',
          boundary ? 'bg-inverse text-white dark:bg-white dark:text-fg'
            : included ? 'bg-[#E9E9EB] hover:bg-[#DCDCDF] dark:bg-[#2D2D34] dark:hover:bg-[#393940]'
              : 'hover:bg-surface-3 dark:hover:bg-surface-3')}>{index + 1}</button>;
    })}
  </div>;
}
