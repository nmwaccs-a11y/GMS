'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, ChevronLeft, ChevronRight } from '@/components/ui/icons';
import { Card, secondaryBtnClass } from '@/components/ui/Primitives';
import { formatPKR, formatQty } from '@/lib/erp-engine';
import type { ActivityDay, activityMonths } from '@/lib/dashboard-data';
import { cn } from '@/lib/utils';
import styles from './DashboardCharts.module.css';

const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const arrowSteps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

type ActivityMetric = 'sales' | 'production';
type DayPreview = { day: ActivityDay; left: number; top: number; width: number; above: boolean };
const shortDay = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function ActivityOverview({ days, metric, previous }: { days: ActivityDay[]; metric: ActivityMetric; previous: number }) {
  const [activeWeek, setActiveWeek] = useState<string | null>(null);
  const sales = metric === 'sales';
  const weeks: { start: string; end: string; value: number }[] = [];
  let total = 0;
  for (const day of days) {
    const value = sales ? day.sales : day.motors + day.fans;
    let week = weeks.at(-1);
    if (!week || new Date(day.date).getUTCDay() === 1) {
      week = { start: day.date, end: day.date, value: 0 };
      weeks.push(week);
    }
    week.end = day.date;
    week.value += value;
    total += value;
  }

  const highest = Math.max(0, ...weeks.map(week => week.value));
  const lowest = Math.min(0, ...weeks.map(week => week.value));
  const span = highest - lowest;
  const baseline = span ? highest / span * 100 : 100;
  const selectedWeek = weeks.find(week => week.start === activeWeek);
  const weekAmount = (value: number) => sales ? formatPKR(value) : formatQty(value, 'units');
  const change = previous > 0 ? Math.round((total - previous) / previous * 1000) / 10 : undefined;
  const metrics = sales ? [
    { label: 'Invoices posted', value: formatQty(days.reduce((sum, day) => sum + day.invoices, 0)) },
  ] : [
    { label: 'Wound motors', value: formatQty(days.reduce((sum, day) => sum + day.motors, 0)) },
    { label: 'Finished fans', value: formatQty(days.reduce((sum, day) => sum + day.fans, 0)) },
  ];

  return <section aria-label={sales ? 'Sales overview' : 'Production overview'}
    className="flex min-w-0 flex-col justify-between gap-4 rounded-lg border border-line bg-surface-2 p-4">
    <div>
      <h3 className="text-sm font-semibold">{sales ? 'Sales overview' : 'Production overview'}</h3>
      <p className="mt-2 text-xs text-fg-3 dark:text-fg-3">{sales ? 'Net sales' : 'Accepted output'}</p>
      <p className="mt-1 break-words text-xl font-semibold tabular-nums">{sales ? formatPKR(total, true) : formatQty(total, 'units')}</p>
      {change !== undefined && <p className="mt-2 flex flex-wrap items-center gap-x-1 text-xs text-fg-3 dark:text-fg-3">
        <span className={cn('inline-flex items-center gap-0.5 font-semibold tabular-nums',
          change > 0 && 'text-[var(--erp-success)]', change < 0 && 'text-[var(--erp-danger)]')}>
          {change > 0 ? <ArrowUpRight className="size-3" aria-hidden="true" /> : change < 0 ? <ArrowDownRight className="size-3" aria-hidden="true" /> : null}
          {change > 0 ? '+' : ''}{change}%
        </span>
        <span>vs previous period</span>
      </p>}
    </div>
    <figure aria-label={sales ? 'Weekly net sales' : 'Weekly accepted output'}>
      <figcaption className="flex min-h-8 flex-wrap items-center justify-between gap-x-2 text-xs text-fg-3 dark:text-fg-3">
        <span>Weekly totals</span>
        <span className="font-semibold tabular-nums text-fg-2">
          {selectedWeek && weekAmount(selectedWeek.value)}
        </span>
      </figcaption>
      <div className={styles.overviewPlot} data-metric={metric}>
        <div className={styles.overviewBaseline} style={{ top: `${baseline}%` }} aria-hidden="true" />
        {weeks.map((week, index) => {
          const date = shortDay.format(new Date(week.start));
          const end = shortDay.format(new Date(week.end));
          const description = `${date}${date === end ? '' : ` to ${end}`}, ${weekAmount(week.value)}`;
          return <button type="button" key={week.start}
            className={styles.overviewWeek} aria-label={description} data-active={activeWeek === week.start}
            onPointerEnter={() => setActiveWeek(week.start)} onPointerLeave={() => setActiveWeek(null)}
            onFocus={() => setActiveWeek(week.start)} onBlur={() => setActiveWeek(null)}
            onClick={() => setActiveWeek(week.start)}>
            <span aria-hidden="true" data-direction={week.value < 0 ? 'negative' : week.value === 0 ? 'zero' : 'positive'}
              className={styles.overviewBar} style={{
                ...(week.value < 0 ? { top: `${baseline}%` } : { bottom: `${100 - baseline}%` }),
                height: week.value === 0 ? 2 : `${Math.abs(week.value) / span * 100}%`,
                animationDelay: `${index * 45}ms`,
              }} />
            <span aria-hidden="true" className={styles.overviewDate}>{Number(week.start.slice(-2))}</span>
          </button>;
        })}
      </div>
      <p className="mt-2 text-xs text-fg-3 dark:text-fg-3">Week starting on</p>
    </figure>
    <dl className="space-y-2 border-t border-line pt-3 text-xs dark:border-line">
      {metrics.map(({ label, value }) => (
        <div key={label} className="flex justify-between gap-2">
          <dt className="text-fg-3 dark:text-fg-3">{label}</dt>
          <dd className="text-right font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  </section>;
}

export function ActivityHeatmap({ rangeKey, months, canSeeSales, previous, onOpenSales }: {
  rangeKey: string;
  months: ReturnType<typeof activityMonths>;
  canSeeSales: boolean;
  previous: Record<ActivityMetric, number>;
  onOpenSales: () => void;
}) {
  const [selectedMetric, setSelectedMetric] = useState<ActivityMetric>('sales');
  const [focusedDate, setFocusedDate] = useState<string | null>(null);
  const [preview, setPreview] = useState<DayPreview | null>(null);
  const calendarRef = useRef<HTMLDivElement>(null);
  const tooltipId = useId();
  const metric = canSeeSales ? selectedMetric : 'production';
  const [page, setPage] = useState({ rangeKey, index: 0, direction: 0 });
  const pageIndex = page.rangeKey === rangeKey ? page.index : 0;
  const pageCount = Math.ceil(months.length / 3);
  const shownMonths = months.slice(pageIndex * 3, pageIndex * 3 + 3);
  const visibleDays = shownMonths.flatMap((month) => month.days);
  const showOverview = months.length === 1 && visibleDays.length > 1;
  const visibleDayIndexes = new Map(visibleDays.map((day, index) => [day.date, index]));

  const amount = (day: ActivityDay) => metric === 'sales' ? Math.abs(day.sales) : day.motors + day.fans;
  const peak = months.reduce((max, month) => month.days.reduce((result, day) => Math.max(result, amount(day)), max), 0);
  const activeDate = focusedDate && visibleDayIndexes.has(focusedDate) ? focusedDate :
    (visibleDays.findLast((day) => amount(day) > 0) ?? visibleDays[0])?.date;

  useEffect(() => {
    if (!preview) return;
    const close = () => setPreview(null);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [preview]);

  function showDay(day: ActivityDay, button: HTMLButtonElement) {
    const rect = button.getBoundingClientRect();
    const width = Math.min(window.innerWidth - 24, 224);
    const left = Math.min(window.innerWidth - width - 12, Math.max(12, rect.left + rect.width / 2 - width / 2));
    const above = rect.top > 155;
    setPreview({ day, left, width, above, top: above ? rect.top - 8 : rect.bottom + 8 });
  }

  function dayLabel(day: ActivityDay) {
    const production = formatQty(day.motors) + ' wound motors, ' + formatQty(day.fans) + ' finished fans';
    if (!canSeeSales) return day.label + ', ' + production;
    return day.label + ', ' + formatPKR(day.sales) + ' net sales, ' + day.invoices + ' invoices, ' + production;
  }

  function movePage(direction: -1 | 1) {
    setPage({ rangeKey, index: pageIndex + direction, direction });
    setPreview(null);
    setFocusedDate(null);
  }

  return (
    <Card className="min-w-0 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Daily activity</h2>
          <p className="mt-0.5 text-[13px] text-fg-3">Darker cells show more activity. Select a day for details.</p>
        </div>
        {canSeeSales && (
          <div role="group" aria-label="Activity shown" className="flex gap-0.5 rounded-lg bg-surface-3 p-0.5">
            {(['sales', 'production'] as const).map((option) => (
              <button key={option} type="button" aria-pressed={metric === option} onClick={() => {
                setSelectedMetric(option);
                setPreview(null);
              }} className={cn('h-7 rounded-md px-2.5 text-[13px] font-medium transition-[background-color,color,box-shadow] duration-150', metric === option
                ? 'bg-surface text-fg shadow-[0_1px_2px_rgb(0_0_0/8%),0_0_0_1px_var(--erp-card-border)]'
                : 'text-fg-3 hover:text-fg')}>
                {option === 'sales' ? 'Sales' : 'Production'}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className={cn('-mx-1 mt-3 overflow-hidden p-1', styles.calendarViewport)}>
      <div ref={calendarRef} key={rangeKey + '-' + pageIndex} data-months={shownMonths.length}
        className={cn(styles.monthGrid, 'grid gap-4', showOverview && styles.withOverview, page.rangeKey === rangeKey && page.direction === 1 && styles.slideFromRight,
          page.rangeKey === rangeKey && page.direction === -1 && styles.slideFromLeft)}>
        {showOverview && <ActivityOverview key={metric} days={visibleDays} metric={metric} previous={previous[metric]} />}
        {shownMonths.map((month) => (
          <section key={month.id} aria-label={month.name} className="min-w-0"
            data-compact-month={shownMonths.length === 1 && month.days.length > 1 ? '' : undefined}>
            <h3 className="mb-1.5 text-sm font-medium">{month.name}</h3>
            <div className={cn('grid grid-cols-7 gap-1 text-center', shownMonths.length === 1 && 'gap-1.5')}>
              {weekdays.map((weekday) => <span key={weekday} aria-hidden="true"
                className={cn('pb-1 text-[11px] font-semibold text-fg-2 dark:text-fg-2', shownMonths.length === 1 && 'text-xs')}>{weekday}</span>)}
              {Array.from({ length: month.offset }, (_, index) => <span key={'empty-' + index} aria-hidden="true" />)}
              {month.days.map((day, index) => (
                <button
                  key={day.date}
                  type="button"
                  data-activity-date={day.date}
                  aria-label={dayLabel(day)}
                  aria-describedby={preview?.day.date === day.date ? tooltipId : undefined}
                  tabIndex={day.date === activeDate ? 0 : -1}
                  data-level={peak ? Math.max(0, Math.ceil(amount(day) / peak * 4)) : 0}
                  className={cn(styles.activityDay, 'grid w-full place-items-center rounded-[5px] text-xs font-medium tabular-nums')}
                  style={{ animationDelay: index * 6 + 'ms' }}
                  onPointerEnter={(event) => { if (event.pointerType === 'mouse') showDay(day, event.currentTarget); }}
                  onPointerLeave={(event) => { if (event.pointerType === 'mouse' && !event.currentTarget.matches(':focus-visible')) setPreview(null); }}
                  onFocus={(event) => { setFocusedDate(day.date); showDay(day, event.currentTarget); }}
                  onBlur={() => setPreview(null)}
                  onClick={(event) => showDay(day, event.currentTarget)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') {
                      setPreview(null);
                      return;
                    }
                    const step = arrowSteps[event.key];
                    if (step === undefined) return;
                    event.preventDefault();
                    const next = visibleDays[(visibleDayIndexes.get(day.date) ?? 0) + step];
                    if (next) calendarRef.current?.querySelector<HTMLButtonElement>('[data-activity-date="' + next.date + '"]')?.focus();
                  }}
                >
                  <span aria-hidden="true">{Number(day.date.slice(-2))}</span>
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 dark:border-line">
        <span className="inline-flex items-center gap-1.5 text-xs text-fg-3 dark:text-fg-3" aria-label="Activity scale from none to high">
          Less {[0, 1, 2, 3, 4].map(level => <span key={level} data-level={level} aria-hidden="true" className={cn(styles.legendDot, 'size-2.5 rounded-xs')} />)} More
        </span>
        {metric === 'sales' ? (
          <button type="button" onClick={onOpenSales} className="inline-flex items-center gap-1 rounded text-[13px] font-medium text-accent-ink hover:underline">
            View invoices <ArrowRight className="size-3.5" aria-hidden="true" />
          </button>
        ) : <span className="text-xs text-fg-3 dark:text-fg-3">Accepted motors and fans</span>}
      </div>
      {pageCount > 1 && <div className="mt-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="Previous months" className={secondaryBtnClass} disabled={pageIndex === 0} onClick={() => movePage(-1)}>
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <span role="status" className="text-center text-xs text-fg-3 dark:text-fg-3">
          Months {pageIndex * 3 + 1}–{pageIndex * 3 + shownMonths.length} of {months.length}
        </span>
        <button type="button" aria-label="Next months" className={secondaryBtnClass} disabled={pageIndex + 1 === pageCount} onClick={() => movePage(1)}>
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>}

      {preview && (
        <div key={preview.day.date} role="tooltip" id={tooltipId} className={cn(styles.activityTooltip, 'pointer-events-none fixed z-[60] rounded-lg border border-line-strong bg-inverse px-3 py-2 text-xs text-white shadow-lg dark:border-line-strong', preview.above && '-translate-y-full')}
          style={{ left: preview.left, top: preview.top, width: preview.width }}>
          <div className="font-semibold">{preview.day.label}</div>
          {canSeeSales && <div className="mt-1 tabular-nums">{formatPKR(preview.day.sales)} net sales · {preview.day.invoices} {preview.day.invoices === 1 ? 'invoice' : 'invoices'}</div>}
          <div className="mt-0.5 tabular-nums text-fg-2">{formatQty(preview.day.motors)} motors · {formatQty(preview.day.fans)} finished fans</div>
        </div>
      )}
    </Card>
  );
}
type ProductionStage = { stage: string; label: string; accepted: number; rejected: number };
const yieldFormat = new Intl.NumberFormat('en-PK', { style: 'percent', maximumFractionDigits: 1 });

function productionRate(rate: number) {
  if (rate > 0 && rate < 0.001) return '<0.1%';
  if (rate < 1 && rate > 0.999) return '>99.9%';
  return yieldFormat.format(rate);
}

export function ProductionChart({ production, onOpen }: { production: ProductionStage[]; onOpen: () => void }) {
  const [selectedStage, setSelectedStage] = useState<string | null>(null);
  const hasOutput = production.some(({ accepted, rejected }) => accepted + rejected > 0);
  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-5">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 gap-y-0.5">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">Production output</h2>
        <button type="button" onClick={onOpen} className="inline-flex items-center gap-1 self-start rounded py-0.5 text-[13px] font-medium text-accent-ink hover:underline">
          View batches <ArrowRight className="size-3.5" aria-hidden="true" />
        </button>
        <p className="col-span-2 mt-0.5 text-[13px] text-fg-3">Accepted and rejected units from posted batches</p>
      </div>

      {hasOutput ? (
        <figure className={cn(styles.productionFigure, 'mt-5 flex flex-1 flex-col')} aria-label="Production output by stage">
          <ul className="grid flex-1 content-center gap-2 sm:gap-3"
            style={{ gridTemplateColumns: `repeat(${production.length}, minmax(0, 1fr))` }}>
            {production.map(({ stage, label, accepted, rejected }, index) => {
              const total = accepted + rejected;
              const acceptedRate = total ? accepted / total : 0;
              const rejectedRate = total ? rejected / total : 0;
              const yieldLabel = total ? productionRate(acceptedRate) : '—';
              const rejectLabel = total ? productionRate(rejectedRate) : '—';

              return (
                <li key={stage} className={cn(styles.productionStageColor, 'min-w-0')} data-stage={stage}>
                  <button type="button" className={styles.productionStage}
                    aria-label={`${label}, ${formatQty(total)} processed, ${formatQty(accepted)} accepted, ${formatQty(rejected)} rejected, ${total ? `${yieldLabel} yield, ${rejectLabel} rejected` : 'no output'}`}
                    aria-pressed={selectedStage === stage}
                    onClick={() => setSelectedStage(selectedStage === stage ? null : stage)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setSelectedStage(null);
                    }}>
                    <span className={styles.productionDial} aria-hidden="true">
                      <svg viewBox="0 0 120 120" className="size-full" fill="none">
                        <circle cx="60" cy="60" r="51" className={styles.productionTrack} />
                        {accepted > 0 && <circle cx="60" cy="60" r="51" pathLength="100"
                          transform="rotate(-90 60 60)" strokeDasharray={`${acceptedRate * 100} 100`}
                          style={{ animationDelay: `${index * 85}ms` }}
                          className={cn(styles.productionArc, styles.productionAccepted)} />}
                        {rejected > 0 && <circle cx="60" cy="60" r="51" pathLength="100"
                          transform={`rotate(${acceptedRate * 360 - 90} 60 60)`} strokeDasharray={`${rejectedRate * 100} 100`}
                          style={{ animationDelay: `${index * 85}ms` }}
                          className={cn(styles.productionArc, styles.productionRejected)} />}
                      </svg>
                      <span className={styles.productionReading}>
                        <strong>{yieldLabel}</strong>
                        <span>{total ? 'Yield' : 'No output'}</span>
                      </span>
                      {total > 0 && <span className={cn(styles.productionReading, styles.productionRejectReading)}>
                        <strong>{rejectLabel}</strong>
                        <span>Rejected</span>
                      </span>}
                    </span>
                    <span className="block text-sm font-semibold">{label}</span>
                    <span className="mt-0.5 block text-xs text-fg-3 dark:text-fg-3">{formatQty(total)} units processed</span>
                    <span className="mt-2 flex flex-wrap justify-center gap-x-2.5 gap-y-1 text-xs font-medium tabular-nums">
                      <span className={styles.productionAcceptedText}>{formatQty(accepted)} accepted</span>
                      <span className={rejected ? 'text-[var(--erp-danger)]' : 'text-fg-3 dark:text-fg-3'}>{formatQty(rejected)} rejected</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <figcaption className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-line pt-3 text-xs text-fg-3 dark:border-line dark:text-fg-3">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-flex gap-0.5" aria-hidden="true">
                {production.map(({ stage }) => (
                  <span key={stage} data-stage={stage} className={cn(styles.productionStageColor, styles.productionStageSwatch, 'size-2 rounded-sm')} />
                ))}
              </span> Accepted
            </span>
            <span className="inline-flex items-center gap-1.5"><span className={cn(styles.productionRejected, 'size-2 rounded-sm')} aria-hidden="true" /> Rejected</span>
          </figcaption>
        </figure>
      ) : (
        <p className="mt-4 rounded-xl bg-surface-2 p-4 text-sm text-fg-3 dark:bg-surface-2 dark:text-fg-3">No posted production batches in this period.</p>
      )}
    </Card>
  );
}
