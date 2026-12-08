import test from 'node:test';
import assert from 'node:assert/strict';
import { applyAttendance, attendanceDuration, attendanceStatus } from './attendance';
import { createInitialSeedData } from './erp-seed';

test('historical attendance updates one day and keeps legacy and overnight records', () => {
  const data = createInitialSeedData();
  const employeeId = data.employees[0].id;
  const legacy = data.attendance.find(record => record.employeeId === employeeId)!;
  const date = '2026-11-21';
  const input = { employeeId, date, status: 'P' as const, checkIn: '17:00', checkOut: '02:00', checkOutNextDay: true };
  const updated = applyAttendance(data, input, '2026-12-08');
  const record = updated.attendance.find(entry => entry.employeeId === employeeId)!;
  assert.deepEqual(record.days, { ...legacy.days, [date]: 'P' });
  assert.deepEqual(record.times?.[date], { checkIn: '17:00', checkOut: '02:00', checkOutNextDay: true, scheduledMinutes: 540 });
  assert.equal(legacy.times, undefined);
  assert.throws(() => applyAttendance(data, { ...input, checkOutNextDay: false }, '2026-12-08'), /before check-in/);
  const cleared = applyAttendance(updated, { ...input, status: '', checkIn: '', checkOut: '', checkOutNextDay: false }, '2026-12-08');
  assert.equal(cleared.attendance.find(entry => entry.employeeId === employeeId)?.days[date], undefined);
  assert.equal(cleared.attendance.find(entry => entry.employeeId === employeeId)?.times?.[date], undefined);
});

test('attendance derives worked time, overtime and half days against the recorded shift', () => {
  const shift = 'Shift A (08:00–17:00)';
  assert.equal(attendanceStatus('OT'), 'P');
  assert.equal(attendanceStatus('H'), 'P');
  assert.equal(attendanceStatus('L'), '');
  assert.deepEqual(attendanceDuration({ checkIn: '08:00', checkOut: '18:30' }, shift),
    { worked: 630, scheduled: 540, overtime: 90, halfDay: false });
  assert.equal(attendanceDuration({ checkIn: '08:00', checkOut: '12:30' }, shift)?.halfDay, true);
  assert.equal(attendanceDuration({ checkIn: '08:00', checkOut: '13:00' }, shift)?.halfDay, false);
  assert.deepEqual(attendanceDuration({ checkIn: '17:00', checkOut: '03:00', checkOutNextDay: true }, 'Shift B (17:00–02:00)'),
    { worked: 600, scheduled: 540, overtime: 60, halfDay: false });
  assert.equal(attendanceDuration({ checkIn: '08:00', checkOut: '18:30', scheduledMinutes: null }, shift)?.overtime, 0);
  assert.equal(attendanceDuration({ checkIn: '08:00' }, shift), undefined);
});
