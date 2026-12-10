import type { ErpSeedData } from './erp-seed';
import type { ProductionRun } from './erp-types';
import { paise } from './inventory-cost';
import { shiftDate } from './procurement';

export type DashboardRange = { start: string; end: string };

const millisecondsPerDay = 24 * 60 * 60 * 1000;
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const fullDate = new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function addMonths(date: Date, months: number) {
  const month = new Date(date);
  month.setUTCMonth(month.getUTCMonth() + months, 1);
  return month;
}

export function monthRange(month: string): DashboardRange {
  const start = month + '-01';
  const lastDay = addMonths(new Date(start), 1);
  lastDay.setUTCDate(0);
  return { start, end: lastDay.toISOString().slice(0, 10) };
}

export function dashboardRangeLabel(range: DashboardRange) {
  if (range.start.endsWith('-01-01') && range.end === range.start.slice(0, 4) + '-12-31') return range.start.slice(0, 4);
  const month = monthRange(range.start.slice(0, 7));
  const start = new Date(range.start);
  const end = new Date(range.end);
  if (range.start === month.start && range.end === month.end) return monthName.format(start);
  return shortDate.formatRange(start, end);
}

export function recordsInRange<T extends { date: string }>(records: T[], range: DashboardRange) {
  return records.filter(({ date }) => date >= range.start && date <= range.end);
}

export function previousDashboardRange(range: DashboardRange): DashboardRange {
  const start = new Date(range.start);
  const end = new Date(range.end);
  const wholeMonths = start.getUTCDate() === 1 && monthRange(range.end.slice(0, 7)).end === range.end;
  const count = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth() + 1;
  const previousStart = wholeMonths
    ? addMonths(start, -count).toISOString().slice(0, 10)
    : shiftDate(range.start, -(Math.round((end.getTime() - start.getTime()) / millisecondsPerDay) + 1));
  return { start: previousStart, end: shiftDate(range.start, -1) };
}

export type ActivityDay = {
  date: string;
  label: string;
  sales: number;
  invoices: number;
  motors: number;
  fans: number;
};

export function activityMonths(data: ErpSeedData, runs: ProductionRun[], range: DashboardRange, showSales = true) {
  const daysByDate = new Map<string, ActivityDay>();
  const { start, end } = range;
  const months: { id: string; name: string; offset: number; days: ActivityDay[] }[] = [];
  const endTime = Date.parse(end);

  for (let time = Date.parse(start); time <= endTime; time += millisecondsPerDay) {
    const date = new Date(time);
    const id = date.toISOString().slice(0, 10);
    if (date.getUTCDate() === 1 || months.length === 0) {
      months.push({ id: id.slice(0, 7), name: monthName.format(date), offset: (date.getUTCDay() + 6) % 7, days: [] });
    }
    const entry = { date: id, label: fullDate.format(date), sales: 0, invoices: 0, motors: 0, fans: 0 };
    months[months.length - 1].days.push(entry);
    daysByDate.set(id, entry);
  }

  if (showSales) {
    const revenue = new Set(data.accounts.filter(account => account.type === 'Revenue').map(account => account.code));
    const invoices = new Set(data.salesInvoices.filter(invoice => invoice.status === 'posted').map(invoice => invoice.invoiceNumber));
    for (const journal of data.journalEntries) {
      const day = daysByDate.get(journal.date);
      if (!day) continue;
      const value = journal.lines.filter(line => revenue.has(line.accountCode))
        .reduce((sum, line) => sum + paise(line.credit) - paise(line.debit), 0);
      day.sales = (paise(day.sales) + value) / 100;
      if (invoices.has(journal.sourceRef)) day.invoices += 1;
    }
  }
  for (const run of runs) {
    const entry = daysByDate.get(run.date);
    if (entry && run.status === 'posted') {
      if (run.stage === 'winding') entry.motors += run.goodQty;
      else entry.fans += run.goodQty;
    }
  }

  return months;
}
