import type { PeriodId } from './erp-types';

export const REPORT_PERIODS = {
  nov_2026: { label: 'November 2026', start: '2026-11-01', end: '2026-11-30' },
  q4_2026: { label: 'October–December 2026', start: '2026-10-01', end: '2026-12-31' },
  fy_2026_27: { label: 'July 2026–June 2027', start: '2026-07-01', end: '2027-06-30' },
} satisfies Record<PeriodId, { label: string; start: string; end: string }>;

export function recordsInPeriod<T extends { date: string }>(records: T[], period: PeriodId) {
  const { start, end } = REPORT_PERIODS[period];
  return records.filter(({ date }) => date >= start && date <= end);
}
