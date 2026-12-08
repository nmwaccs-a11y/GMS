import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { applyAttendance, attendanceDuration } from './attendance';
import { applyPieceRate, batchPieceRate } from './piece-rates';
import { applyWorkShift, formatClock, parseClock, resolveShift } from './work-shifts';

test('configured overnight shifts assign by ID and retain the schedule on recorded attendance', () => {
  const data = createInitialSeedData();
  const employee = data.employees[0];
  assert.equal(resolveShift(data.workShifts, employee.shift)?.name, 'Shift A');
  assert.equal(formatClock(parseClock('12:15 AM')), '12:15 AM');
  const created = applyWorkShift(data, { name: 'Night dispatch', startTime: '21:30', endTime: '05:30' }, 'shift-night');
  const assigned = {
    ...created, employees: created.employees.map(item => item.id === employee.id ? { ...item, shift: 'shift-night' } : item),
  };
  const date = '2026-12-06';
  const marked = applyAttendance(assigned, {
    employeeId: employee.id, date, status: 'P', checkIn: '21:30', checkOut: '06:30', checkOutNextDay: true,
  }, '2026-12-08');
  const edited = applyWorkShift(marked, { name: 'Night dispatch', startTime: '21:30', endTime: '07:30' }, 'shift-night', 'shift-night');
  const times = edited.attendance.find(entry => entry.employeeId === employee.id)?.times?.[date];
  assert.equal(times?.scheduledMinutes, 480);
  assert.equal(attendanceDuration(times, 'shift-night', edited.workShifts)?.overtime, 60);
});

test('piece rates apply by model and effective date and preserve the rate on an existing batch', () => {
  const data = createInitialSeedData();
  const input = { operation: 'Motor Winding' as const, modelCode: 'SA-MTR-56', ratePerGoodUnit: 222, effectiveFrom: '2026-12-01' };
  const configured = applyPieceRate(data, input, 'new-rate');
  assert.equal(batchPieceRate(configured, 'winding', 'item-mtr-56', '2026-11-30'), 165);
  assert.equal(batchPieceRate(configured, 'winding', 'item-mtr-56', '2026-12-01'), 222);
  assert.equal(batchPieceRate(configured, 'assembly', 'item-fan-56d', '2026-12-01'), 120);
  const previous = data.productionRuns.find(run => run.batchNumber === 'WDG-2026-112')!;
  assert.equal(batchPieceRate(configured, 'winding', 'item-mtr-56', '2026-12-01', previous), 165);
  assert.throws(() => applyPieceRate(configured, input, 'duplicate'), /already exists/);
  assert.deepEqual(configured.thekaExceptions, data.thekaExceptions);
});
