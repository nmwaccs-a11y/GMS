import assert from 'node:assert/strict';
import test from 'node:test';
import { activityMonths, monthRange, previousDashboardRange, recordsInRange } from './dashboard-data';
import { createInitialSeedData } from './erp-seed';

test('dashboard dates include both ends and compare full months or equal-length ranges', () => {
  assert.deepEqual(monthRange('2028-02'), { start: '2028-02-01', end: '2028-02-29' });
  assert.deepEqual(previousDashboardRange(monthRange('2026-12')), monthRange('2026-11'));
  const range = { start: '2026-11-25', end: '2026-12-02' };
  assert.deepEqual(previousDashboardRange(range), { start: '2026-11-17', end: '2026-11-24' });
  const records = [{ date: '2026-11-24' }, { date: range.start }, { date: range.end }, { date: '2026-12-03' }];
  assert.deepEqual(recordsInRange(records, range), records.slice(1, 3));
});

test('daily activity uses selected days, posted sales, and credits on their own date', () => {
  const data = createInitialSeedData();
  const range = { start: '2026-11-23', end: '2026-12-02' };
  data.journalEntries.push({ id: 'return', entryNo: 'JV-RETURN', sourceRef: 'SR-1', date: range.end,
    category: 'sales', description: 'Return', lines: [
      { accountCode: '4010', accountName: 'Sales', debit: 7450, credit: 0 },
      { accountCode: '1100', accountName: 'AR', debit: 0, credit: 7450 },
    ] });
  const months = activityMonths(data, data.productionRuns, range);
  assert.deepEqual(months.map(month => month.days.length), [8, 2]);
  assert.equal(months[0].offset, 0);
  assert.equal(months[0].days[0].sales, 1341000);
  assert.equal(months[1].days[1].date, range.end);
  assert.equal(months[1].days[1].sales, -7450);
});
