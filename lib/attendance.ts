import type { ErpSeedData } from './erp-seed';
import type { AttendanceCode, AttendanceTimes, Employee, WorkShift } from './erp-types';
import { clockMinutes, resolveShift, shiftDuration } from './work-shifts';
import { checkDate, factoryDate } from './procurement';

export const ATTENDANCE_LABELS = {
  P: 'Present',
  A: 'Absent',
  '': 'Unmarked',
} as const;

export type AttendanceStatus = keyof typeof ATTENDANCE_LABELS;

export function attendanceStatus(code: AttendanceCode | undefined): AttendanceStatus {
  if (code === 'A') return 'A';
  return code === 'P' || code === 'H' || code === 'OT' ? 'P' : '';
}

export function attendanceDuration(times: AttendanceTimes | undefined, shift: Employee['shift'], shifts?: WorkShift[]) {
  if (!times?.checkIn || !times.checkOut) return;
  const worked = clockMinutes(times.checkOut) - clockMinutes(times.checkIn) + (times.checkOutNextDay ? 24 * 60 : 0);
  if (!Number.isFinite(worked) || worked < 0) return;
  const scheduled = times.scheduledMinutes === undefined ? shiftDuration(resolveShift(shifts, shift)) : times.scheduledMinutes;
  return {
    worked, scheduled,
    overtime: scheduled ? Math.max(0, worked - scheduled) : 0,
    halfDay: scheduled !== null && worked > 0 && worked <= scheduled / 2,
  };
}

export type AttendanceInput = {
  employeeId: string;
  date: string;
  status: AttendanceStatus;
  checkIn: string;
  checkOut: string;
  checkOutNextDay: boolean;
};

export function applyAttendance(data: ErpSeedData, input: AttendanceInput, today = factoryDate()): ErpSeedData {
  const { employeeId, date, status, checkIn, checkOut, checkOutNextDay } = input;
  checkDate(date);
  if (date > today) throw new Error('Choose today or an earlier date.');
  const employee = data.employees.find(entry => entry.id === employeeId);
  if (!employee) throw new Error('This employee could not be found.');
  if (employee.startDate && date < employee.startDate) throw new Error('Attendance cannot be recorded before the employee’s start date.');
  if (!Object.hasOwn(ATTENDANCE_LABELS, status)) throw new Error('Choose a valid attendance status.');
  if ((checkIn || checkOut) && status !== 'P') {
    throw new Error('Check-in and check-out require Present.');
  }
  if ([checkIn, checkOut].some(time => time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    throw new Error('Enter a valid check-in or check-out time.');
  }
  if (checkOutNextDay && (!checkOut || date === today)) {
    throw new Error('An overnight check-out can be recorded once the next day begins.');
  }
  if (checkIn && checkOut && !checkOutNextDay && checkOut < checkIn) {
    throw new Error('Check-out cannot be before check-in. Select Next-day check-out for an overnight shift.');
  }

  const existing = data.attendance.find(record => record.employeeId === employeeId);
  const days = { ...existing?.days };
  const times = { ...existing?.times };
  if (status) days[date] = status;
  else delete days[date];
  if (checkIn || checkOut) {
    const recordedShift = existing?.times?.[date]?.scheduledMinutes;
    times[date] = {
      checkIn: checkIn || undefined, checkOut: checkOut || undefined, checkOutNextDay: checkOutNextDay || undefined,
      scheduledMinutes: recordedShift === undefined ? shiftDuration(resolveShift(data.workShifts, employee.shift)) : recordedShift,
    };
  } else {
    delete times[date];
  }
  const updated = { employeeId, days, times };
  return {
    ...data,
    attendance: existing ? data.attendance.map(record => record === existing ? updated : record) : [...data.attendance, updated],
  };
}
