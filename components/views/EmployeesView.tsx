'use client';

import { useState } from 'react';
import { Pencil, Plus } from '@/components/ui/icons';
import { Card, EmptyState, PageHeader, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { getRolePermissions, maskSensitiveValue } from '@/lib/erp-engine';
import { canAddEmployee, EARNING_LABELS, formatPayRate, SCHEDULE_LABELS } from '@/lib/employee-records';
import { resolveShift, shiftHoursLabel } from '@/lib/work-shifts';
import { EmployeeFormDialog } from './EmployeeFormDialog';
import { EmployeeDirectoryFilters, matchesEmployee } from './EmployeeDirectoryFilters';

export function EmployeesView() {
  const { data, role, navigate } = useErp();
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [earningMethod, setEarningMethod] = useState('');
  const [form, setForm] = useState<{ employeeId?: string } | null>(null);
  const canManage = canAddEmployee(role);
  const { canViewIndividualWages } = getRolePermissions(role);
  const employees = data.employees;
  const selectedEmployee = employees.find(employee => employee.id === form?.employeeId);
  const results = employees.filter(employee => matchesEmployee(employee, query, department) &&
    (!earningMethod || employee.earningMethod === earningMethod));
  const filtered = Boolean(query || department || earningMethod);

  return (
    <div className="space-y-5">
      <PageHeader title="Employees" subtitle="Find employees by department, job title, or earning method."
        actions={<>
          <button type="button" onClick={() => navigate('hr_payroll', 'pay_agreements')} className={secondaryBtnClass}>Pay agreements</button>
          {canManage && <button type="button" onClick={() => setForm({})} className={primaryBtnClass}>
            <Plus className="size-4" aria-hidden="true" /> Add employee
          </button>}
        </>} />

      <EmployeeDirectoryFilters query={query} setQuery={setQuery} department={department} setDepartment={setDepartment}>
        <SearchableDropdown aria-label="Filter by earning method" className="w-full sm:w-56"
          value={earningMethod} onChange={setEarningMethod}
          options={[{ value: '', label: 'All earning methods' }, ...Object.entries(EARNING_LABELS).map(([value, label]) => ({ value, label }))]} />
      </EmployeeDirectoryFilters>

      <p className="text-sm text-[var(--erp-chart-caption)]" aria-live="polite">
        {results.length} of {employees.length} employees
      </p>
      {results.length ? <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
        {results.map(employee => {
          const shift = resolveShift(data.workShifts, employee.shift);
          return <Card key={employee.id} className="flex min-w-0 flex-col p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="break-words text-base font-semibold">{employee.name}</h2>
              <p className="mt-0.5 text-sm text-[var(--erp-chart-caption)]">{employee.designation}</p>
            </div>
            {canManage && <IconAction icon={Pencil} label={`Edit ${employee.name}`} hint="Edit employee"
              className="text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]" onClick={() => setForm({ employeeId: employee.id })} />}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-[var(--erp-card-border)] pt-4 text-sm">
            <div><dt className="text-xs text-[var(--erp-chart-caption)]">Department</dt><dd className="mt-0.5 font-medium">{employee.department}</dd></div>
            <div><dt className="text-xs text-[var(--erp-chart-caption)]">Shift</dt><dd className="mt-0.5 font-medium">{shift ? shift.name : 'Unassigned'}{shift && <span className="block text-xs text-[var(--erp-chart-caption)]">{shiftHoursLabel(shift)}</span>}</dd></div>
            <div><dt className="text-xs text-[var(--erp-chart-caption)]">Earning method</dt><dd className="mt-0.5 font-medium">{EARNING_LABELS[employee.earningMethod]}</dd></div>
            <div><dt className="text-xs text-[var(--erp-chart-caption)]">Payment schedule</dt><dd className="mt-0.5 font-medium">{SCHEDULE_LABELS[employee.paymentSchedule]}</dd></div>
            {employee.earningMethod === 'theka_piece_rate' && <div><dt className="text-xs text-[var(--erp-chart-caption)]">Production crew</dt><dd className="mt-0.5 font-medium">{employee.crewName ?? 'Not in a crew'}{employee.crewName && employee.crewSplitPct !== undefined && <span className="block text-xs text-[var(--erp-chart-caption)]">{employee.crewSplitPct}% of crew pay</span>}</dd></div>}
            {employee.startDate && <div><dt className="text-xs text-[var(--erp-chart-caption)]">Start date</dt><dd className="mt-0.5">{employee.startDate}</dd></div>}
            {employee.phone && <div><dt className="text-xs text-[var(--erp-chart-caption)]">Phone</dt><dd className="mt-0.5">{employee.phone}</dd></div>}
          </dl>
          <div className="mt-auto pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--erp-card-border)] pt-3 text-sm">
              <span className={employee.status === 'active' ? 'text-[var(--erp-success)]' : 'text-[var(--erp-chart-caption)]'}>
                {employee.status === 'on_leave' ? 'On leave' : 'Active'}
              </span>
              <span className="font-semibold tabular-nums">
                <span className="mr-2 text-xs font-normal text-[var(--erp-chart-caption)]">Base rate</span>
                {maskSensitiveValue(formatPayRate(employee.baseRate), canViewIndividualWages)}
              </span>
            </div>
          </div>
        </Card>; })}
      </div> : <Card><EmptyState title={filtered ? 'No matching employees' : 'No employees yet'}
        description={filtered ? 'Try a different search or clear the filters.' : 'Add an employee to start your directory.'}
        actionLabel={filtered ? 'Clear filters' : undefined}
        onAction={filtered ? () => { setQuery(''); setDepartment(''); setEarningMethod(''); } : undefined} /></Card>}

      {form && canManage && (!form.employeeId || selectedEmployee) && (
        <EmployeeFormDialog employee={selectedEmployee} onClose={() => setForm(null)} />
      )}
    </div>
  );
}
