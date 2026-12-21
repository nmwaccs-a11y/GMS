'use client';

import { useId, useState, type FormEvent } from 'react';
import { ArrowRight, CalendarClock, Clock3, Pencil, Plus, Users } from '@/components/ui/icons';
import { Card, PageHeader, inputClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { IconAction } from '@/components/ui/IconAction';
import { useErp } from '@/lib/erp-store';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';
import { canAddEmployee } from '@/lib/employee-records';
import type { WorkShift } from '@/lib/erp-types';
import { formatClock, parseClock, resolveShift, shiftDuration, shiftHoursLabel, workShifts } from '@/lib/work-shifts';

export function ShiftsView() {
  const { data, role } = useErp();
  const [form, setForm] = useState<{ shift?: WorkShift } | null>(null);
  const canManage = canAddEmployee(role);
  return <div className="space-y-5">
    <PageHeader title="Shifts" subtitle="Set the work hours available for employee assignments."
      actions={canManage && <PrimaryButton type="button" onClick={() => setForm({})}>
        <Plus className="size-4" aria-hidden="true" /> Add shift
      </PrimaryButton>} />
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {workShifts(data.workShifts).map(shift => {
        const assigned = data.employees.filter(employee => resolveShift(data.workShifts, employee.shift)?.id === shift.id).length;
        const minutes = shiftDuration(shift) ?? 0;
        return <Card key={shift.id} className="space-y-3 p-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold">{shift.name}</h2>
            {canManage && <IconAction icon={Pencil} label={`Edit ${shift.name}`} hint="Edit shift"
              className="text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]" onClick={() => setForm({ shift })} />}
          </div>
          <p className="flex items-center gap-2 text-sm font-medium"><Clock3 className="size-4" aria-hidden="true" />{shiftHoursLabel(shift)}</p>
          <div className="flex flex-wrap justify-between gap-2 border-t border-[var(--erp-card-border)] pt-3 text-sm text-[var(--erp-chart-caption)]">
            <span className="flex items-center gap-2"><Users className="size-4" aria-hidden="true" />{assigned} assigned</span>
            <span>{Math.floor(minutes / 60)} hr{minutes % 60 ? ` ${minutes % 60} min` : ''}</span>
          </div>
        </Card>;
      })}
    </div>
    <p className="text-sm text-[var(--erp-chart-caption)]">
      {data.employees.filter(employee => !resolveShift(data.workShifts, employee.shift)).length} employees without a shift
    </p>
    {form && canManage && <ShiftDialog shift={form.shift} onClose={() => setForm(null)} />}
  </div>;
}

function previewTime(value: string) {
  try { return parseClock(value); } catch { return ''; }
}

function ShiftDialog({ shift, onClose }: { shift?: WorkShift; onClose: () => void }) {
  const { data, saveWorkShift } = useErp();
  const id = useId();
  const [name, setName] = useState(shift?.name ?? '');
  const [start, setStart] = useState(shift ? formatClock(shift.startTime) : '');
  const [end, setEnd] = useState(shift ? formatClock(shift.endTime) : '');
  const [error, setError] = useState('');
  const startTime = previewTime(start);
  const endTime = previewTime(end);
  const hasSchedule = Boolean(startTime && endTime && startTime !== endTime);
  const overnight = hasSchedule && endTime < startTime;
  const duration = hasSchedule ? shiftDuration({ id: '', name, startTime, endTime }) ?? 0 : 0;
  const assigned = shift ? data.employees.filter(employee => resolveShift(data.workShifts, employee.shift)?.id === shift.id).length : 0;
  const scheduleChanged = shift && hasSchedule && (startTime !== shift.startTime || endTime !== shift.endTime);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const result = saveWorkShift({ name, startTime: parseClock(start), endTime: parseClock(end) }, shift?.id);
      if (result) setError(result.error);
      else onClose();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The shift could not be saved.');
    }
  }

  return <PayrollConfigDialog formId={id} title={shift ? 'Edit shift' : 'Add shift'}
    subtitle={shift ? shift.name : 'Set the scheduled hours employees can be assigned.'}
    saveLabel="Save shift" error={error} onClose={onClose} onSubmit={save}
    preview={<PayrollPreview title="Schedule preview">
      <div className="rounded-lg border border-[var(--erp-card-border)] bg-white p-4 dark:bg-surface">
        <p className="break-words text-base font-semibold">{name.trim() || 'New shift'}</p>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <div><p className="text-xs text-[var(--erp-chart-caption)]">Starts</p>
            <p className="mt-1 font-semibold tabular-nums">{startTime ? formatClock(startTime) : '—'}</p></div>
          <ArrowRight className="size-4 text-[var(--erp-chart-caption)]" aria-hidden="true" />
          <div className="text-right"><p className="text-xs text-[var(--erp-chart-caption)]">{overnight ? 'Ends next day' : 'Ends'}</p>
            <p className="mt-1 font-semibold tabular-nums">{endTime ? formatClock(endTime) : '—'}</p></div>
        </div>
      </div>
      <dl className="mt-2 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Scheduled duration">
          {hasSchedule ? `${Math.floor(duration / 60)} hr${duration % 60 ? ` ${duration % 60} min` : ''}` : '—'}
        </PayrollPreviewRow>
        {shift && <PayrollPreviewRow label="Employees assigned">{assigned}</PayrollPreviewRow>}
        {scheduleChanged && <PayrollPreviewRow label="Current schedule">{shiftHoursLabel(shift)}</PayrollPreviewRow>}
      </dl>
      <p className="mt-3 border-t border-[var(--erp-card-border)] pt-3 text-xs leading-relaxed text-[var(--erp-chart-caption)]">
        {shift ? 'New attendance entries use these hours for employees assigned to this shift. Recorded attendance keeps its scheduled duration.'
          : 'After saving, this shift can be assigned in employee forms and used to compare scheduled and actual attendance hours.'}
      </p>
    </PayrollPreview>}>
    <PayrollFormSection title="Shift details" icon={CalendarClock}>
      <label className="block space-y-1 text-sm font-medium">Shift name
        <input name="name" value={name} onChange={event => setName(event.target.value)} className={inputClass} required maxLength={60} placeholder="e.g. Evening assembly" />
      </label>
    </PayrollFormSection>
    <PayrollFormSection title="Scheduled hours" icon={Clock3}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block space-y-1 text-sm font-medium">Start time
          <input name="start" value={start} onChange={event => setStart(event.target.value)} placeholder="8:00 AM" className={inputClass} required />
        </label>
        <label className="block space-y-1 text-sm font-medium">End time
          <input name="end" value={end} onChange={event => setEnd(event.target.value)} placeholder="5:00 PM" className={inputClass} required />
        </label>
      </div>
      <p className="text-xs leading-relaxed text-[var(--erp-chart-caption)]">
        Use AM or PM. An end time earlier than the start time falls on the next day.
      </p>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
