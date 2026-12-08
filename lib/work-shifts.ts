import type { ErpSeedData } from './erp-seed';
import type { WorkShift } from './erp-types';

const standardShifts: WorkShift[] = [
  { id: 'shift-a', name: 'Shift A', startTime: '08:00', endTime: '17:00' },
  { id: 'shift-b', name: 'Shift B', startTime: '17:00', endTime: '02:00' },
];
const legacyShiftIds: Record<string, string> = {
  'Shift A (08:00–17:00)': 'shift-a',
  'Shift B (17:00–02:00)': 'shift-b',
};

export type ShiftInput = Omit<WorkShift, 'id'>;

export function workShifts(shifts: WorkShift[] | undefined) {
  return shifts ?? standardShifts;
}

export function resolveShift(shifts: WorkShift[] | undefined, value?: string) {
  const id = value ? legacyShiftIds[value] ?? value : undefined;
  return workShifts(shifts).find(shift => shift.id === id);
}

export function formatClock(time: string) {
  const [hour, minute] = time.split(':');
  const hours = Number(hour);
  return `${hours % 12 || 12}:${minute} ${hours >= 12 ? 'PM' : 'AM'}`;
}

export function parseClock(value: string) {
  const match = /^(0?[1-9]|1[0-2]):([0-5]\d)\s*(am|pm)$/i.exec(value.trim());
  if (!match) throw new Error('Enter each time in 12-hour format, such as 8:00 AM.');
  const hours = Number(match[1]) % 12 + (match[3].toLowerCase() === 'pm' ? 12 : 0);
  return `${String(hours).padStart(2, '0')}:${match[2]}`;
}

export function shiftHoursLabel(shift: WorkShift) {
  return formatClock(shift.startTime) + ' – ' + formatClock(shift.endTime) +
    (shift.endTime < shift.startTime ? ' next day' : '');
}

export function clockMinutes(time: string) {
  const [hour, minute] = time.split(':').map(Number);
  return hour * 60 + minute;
}

export function shiftDuration(shift: WorkShift | undefined) {
  return shift ? (clockMinutes(shift.endTime) - clockMinutes(shift.startTime) + 1440) % 1440 : null;
}

export function applyWorkShift(data: ErpSeedData, input: ShiftInput, id: string, editId?: string): ErpSeedData {
  const shifts = workShifts(data.workShifts);
  const existing = editId ? shifts.find(shift => shift.id === editId) : undefined;
  const name = input.name.trim();
  if (editId && !existing) throw new Error('This shift could not be found.');
  if (!name || name.toLowerCase() === 'unassigned') throw new Error('Enter a shift name.');
  if (shifts.some(shift => shift.id !== editId && shift.name.toLowerCase() === name.toLowerCase())) {
    throw new Error('A shift with this name already exists.');
  }
  if (![input.startTime, input.endTime].every(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new Error('Enter a valid start and end time.');
  }
  if (input.startTime === input.endTime) throw new Error('Start and end times must be different.');
  const shift = { ...input, id: existing?.id ?? id, name };
  const attendance = existing ? data.attendance.map(record => {
    const employee = data.employees.find(entry => entry.id === record.employeeId);
    if (!record.times || resolveShift(data.workShifts, employee?.shift)?.id !== existing.id) return record;
    return { ...record, times: Object.fromEntries(Object.entries(record.times).map(([date, times]) => [date, {
      ...times, scheduledMinutes: times.scheduledMinutes === undefined ? shiftDuration(existing) : times.scheduledMinutes,
    }])) };
  }) : data.attendance;
  return { ...data, attendance, workShifts: existing ? shifts.map(entry => entry.id === existing.id ? shift : entry) : [...shifts, shift] };
}
