'use client';

import { useId, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Pencil, Plus } from '@/components/ui/icons';
import { Card, Modal, PageHeader, inputClass } from '@/components/ui/Primitives';
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group';
import { GlassCheckbox, PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { ATTENDANCE_LABELS, attendanceDuration, attendanceStatus, type AttendanceStatus } from '@/lib/attendance';
import { useErp } from '@/lib/erp-store';
import type { AttendanceRecord, Employee } from '@/lib/erp-types';
import { factoryDate, shiftDate } from '@/lib/procurement';
import { formatClock } from '@/lib/work-shifts';
import { cn } from '@/lib/utils';
import { EmployeeDirectoryFilters, matchesEmployee } from './EmployeeDirectoryFilters';

const statusColors: Record<AttendanceStatus, string> = {
  P: 'bg-[var(--erp-success-soft)] text-[var(--erp-success)]',
  A: 'bg-[var(--erp-danger-soft)] text-[var(--erp-danger)]',
  '': 'bg-[var(--accent-soft)] text-[var(--erp-chart-caption)]',
};

function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const remainder = minutes % 60;
  return [hours ? hours + ' h' : '', remainder || !hours ? remainder + ' min' : ''].filter(Boolean).join(' ');
}

const dateLabel = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'full', timeZone: 'UTC',
});

const factoryClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

export function AttendanceView() {
  const { data } = useErp();
  const today = factoryDate();
  const [date, setDate] = useState(today);
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && date <= today;
  const records = new Map(data.attendance.map(record => [record.employeeId, record]));
  const selectedEmployee = data.employees.find(employee => employee.id === employeeId);

  const rows = data.employees.map(employee => {
    const record = records.get(employee.id);
    const status = attendanceStatus(record?.days[date]);
    const times = record?.times?.[date];
    return { employee, status, times, beforeStart: Boolean(employee.startDate && date < employee.startDate) };
  });
  const visibleRows = rows.filter(({ employee }) => matchesEmployee(employee, query, department));
  return (
    <div className="space-y-5">
      <PageHeader title="Attendance" subtitle="Record and review employee attendance by date." />
      <Card>
        <div className="flex flex-wrap items-end justify-between gap-4 p-4 sm:px-5">
          <div>
            <h2 className="text-base font-semibold">{validDate ? dateLabel.format(new Date(date + 'T00:00:00Z')) : 'Choose an attendance date'}</h2>
            <p className="mt-1 text-sm text-[var(--erp-chart-caption)]">Check-in and check-out use Pakistan time.</p>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="block space-y-1 text-sm font-medium">
              <span>Attendance date</span>
              <DateField value={date} max={today} className={inputClass} onChange={event => setDate(event.target.value)} />
            </label>
            <GlassButtonGroup size="sm" aria-label="Move by day" className="glass-button mb-0.5 bg-surface">
              <GlassButtonGroupItem aria-label="Previous day" disabled={!validDate} onClick={() => setDate(shiftDate(date, -1))}><ChevronLeft aria-hidden="true" /></GlassButtonGroupItem>
              <GlassButtonGroupItem onClick={() => setDate(today)}>Today</GlassButtonGroupItem>
              <GlassButtonGroupItem aria-label="Next day" disabled={!validDate || date >= today} onClick={() => setDate(shiftDate(date, 1))}><ChevronRight aria-hidden="true" /></GlassButtonGroupItem>
            </GlassButtonGroup>
          </div>
        </div>
      </Card>
      {validDate && <>
        <EmployeeDirectoryFilters query={query} setQuery={setQuery} department={department} setDepartment={setDepartment} />
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[var(--field-surface-muted)] text-[var(--erp-chart-caption)]">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Employee</th>
                  <th scope="col" className="px-4 py-3 font-medium">Department</th>
                  <th scope="col" className="px-4 py-3 font-medium">Status</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 font-medium">Check-in</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 font-medium">Check-out</th>
                  <th scope="col" className="whitespace-nowrap px-4 py-3 font-medium">Hours worked</th>
                  <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--erp-card-border)]">
                {visibleRows.map(({ employee, status, times, beforeStart }) => {
                  const duration = status === 'P' ? attendanceDuration(times, employee.shift, data.workShifts) : undefined;
                  return <tr key={employee.id}>
                    <th scope="row" className="min-w-40 px-5 py-3 font-medium">
                      {employee.name}
                      <span className="mt-0.5 block text-xs font-normal text-[var(--erp-chart-caption)]">{employee.designation}</span>
                    </th>
                    <td className="px-4 py-3 text-[var(--erp-chart-caption)]">{employee.department}</td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <span className={cn('rounded-md px-2 py-1 text-xs font-medium', statusColors[status])}>
                        {beforeStart ? 'Before start date' : ATTENDANCE_LABELS[status]}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums">{times?.checkIn ? formatClock(times.checkIn) : '—'}</td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {times?.checkOut ? formatClock(times.checkOut) : '—'}
                      {times?.checkOutNextDay && <span className="ml-1 text-xs text-[var(--erp-chart-caption)]">next day</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {duration ? durationLabel(duration.worked) : '—'}
                      {duration && duration.overtime > 0 && <span className="block text-xs font-medium text-[var(--erp-success)]">
                        {durationLabel(duration.overtime)} overtime
                      </span>}
                      {duration?.halfDay && <span className="block text-xs text-[var(--erp-chart-caption)]">Half day</span>}
                      {duration?.scheduled === null && <span className="block text-xs text-[var(--erp-chart-caption)]">No shift assigned</span>}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {!beforeStart && <SecondaryButton type="button" onClick={() => setEmployeeId(employee.id)}
                        aria-label={`${status ? 'Edit' : 'Mark'} attendance for ${employee.name}`}
                        className="whitespace-nowrap">
                        {status ? <Pencil className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
                        {status ? 'Edit' : 'Mark'}
                      </SecondaryButton>}
                    </td>
                  </tr>;
                })}
                {!visibleRows.length && <tr><td colSpan={7} className="px-5 py-8 text-center text-[var(--erp-chart-caption)]">No matching employees.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
      </>}

      {validDate && selectedEmployee && <AttendanceDialog employee={selectedEmployee} date={date} today={today}
        record={records.get(selectedEmployee.id)} onClose={() => setEmployeeId(null)} />}
    </div>
  );
}

function AttendanceDialog({ employee, date, today, record, onClose }: {
  employee: Employee; date: string; today: string; record?: AttendanceRecord; onClose: () => void;
}) {
  const { saveAttendance } = useErp();
  const formId = useId();
  const existingStatus = attendanceStatus(record?.days[date]);
  const existingTimes = record?.times?.[date];
  const [status, setStatus] = useState<AttendanceStatus>(existingStatus || 'P');
  const [checkIn, setCheckIn] = useState(existingTimes?.checkIn ?? '');
  const [checkOut, setCheckOut] = useState(existingTimes?.checkOut ?? '');
  const [nextDay, setNextDay] = useState(existingTimes?.checkOutNextDay ?? false);
  const [error, setError] = useState('');
  const hasWorkTime = status === 'P';

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = saveAttendance({
      employeeId: employee.id, date, status,
      checkIn: hasWorkTime ? checkIn : '', checkOut: hasWorkTime ? checkOut : '',
      checkOutNextDay: hasWorkTime && Boolean(checkOut) && nextDay,
    });
    if (result) setError(result.error);
    else onClose();
  }

  return <Modal open compact onClose={onClose} title={existingStatus ? 'Edit attendance' : 'Mark attendance'}
    subtitle={employee.name + ' · ' + dateLabel.format(new Date(date + 'T00:00:00Z'))}
    footer={<div className="flex flex-wrap justify-end gap-2">
      {error && <p role="alert" className="basis-full text-sm text-[var(--erp-danger)]">{error}</p>}
      <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
      <PrimaryButton type="submit" form={formId}>Save attendance</PrimaryButton>
    </div>}>
    <form id={formId} onSubmit={submit} className="space-y-4">
      <div className="space-y-1 text-sm font-medium">
        <label htmlFor="attendance-status">Status</label>
        <SearchableDropdown id="attendance-status" placeholder="Unmarked" value={status}
          onChange={value => setStatus(value as AttendanceStatus)}
          options={Object.entries(ATTENDANCE_LABELS).map(([value, label]) => ({ value, label }))} />
      </div>
      {hasWorkTime && <>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block space-y-1 text-sm font-medium">
              <span>Check-in</span>
              <input type="time" value={checkIn} className={inputClass} onChange={event => setCheckIn(event.target.value)} />
            </label>
            {date === today && <button type="button" className="mt-1 text-xs font-medium underline underline-offset-2"
              onClick={() => setCheckIn(factoryClock.format(new Date()))}>Use current check-in time</button>}
          </div>
          <div>
            <label className="block space-y-1 text-sm font-medium">
              <span>Check-out</span>
              <input type="time" value={checkOut} className={inputClass} onChange={event => setCheckOut(event.target.value)} />
            </label>
            {date === today && <button type="button" className="mt-1 text-xs font-medium underline underline-offset-2"
              onClick={() => setCheckOut(factoryClock.format(new Date()))}>Use current check-out time</button>}
          </div>
        </div>
        {date < today && <label className="flex items-center gap-2 text-sm">
          <GlassCheckbox checked={nextDay} onChange={setNextDay} />
          Next-day check-out
        </label>}
      </>}
    </form>
  </Modal>;
}
