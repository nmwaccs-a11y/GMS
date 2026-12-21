'use client';

import { useId, useState, type FormEvent } from 'react';
import { Banknote, CalendarClock, Pencil } from '@/components/ui/icons';
import { Card, PageHeader, inputClass } from '@/components/ui/Primitives';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { maskSensitiveValue } from '@/lib/erp-engine';
import { canAddEmployee, EARNING_LABELS, formatPayRate, SCHEDULE_LABELS } from '@/lib/employee-records';
import type { Employee, EarningMethod, PaymentSchedule } from '@/lib/erp-types';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';
import { EmployeeDirectoryFilters, matchesEmployee } from './EmployeeDirectoryFilters';
import { SecondaryButton } from '@/components/ui/Glass';

export function PayAgreementsView({ wagesOnly = false }: { wagesOnly?: boolean }) {
  const { data, role, navigate } = useErp();
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [employeeId, setEmployeeId] = useState<string | null>(null);
  const canManage = canAddEmployee(role);
  const entries = data.employees.filter(employee => (!wagesOnly || employee.earningMethod !== 'theka_piece_rate') &&
    matchesEmployee(employee, query, department));
  const monthlyTotal = data.employees.filter(employee => employee.earningMethod === 'monthly_salary')
    .reduce((total, employee) => total + employee.baseRate, 0);
  const editing = data.employees.find(employee => employee.id === employeeId);
  return <div className="space-y-5">
    <PageHeader title={wagesOnly ? 'Salary & wage payroll' : 'Pay agreements'}
      subtitle={wagesOnly ? 'Review the pay agreements for monthly, daily, and fixed weekly wages.' : 'Review how each employee earns and when they are paid.'}
      actions={wagesOnly && <SecondaryButton type="button" onClick={() => navigate('hr_payroll', 'pay_agreements')}>All pay agreements</SecondaryButton>} />
    <EmployeeDirectoryFilters query={query} setQuery={setQuery} department={department} setDepartment={setDepartment} />
    <Card className="overflow-x-auto">
      {wagesOnly && canManage && <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--erp-card-border)] px-5 py-3 text-sm">
        <span className="text-[var(--erp-chart-caption)]">Total monthly base salaries</span>
        <span className="font-semibold tabular-nums">{formatPayRate(monthlyTotal)}</span>
      </div>}
      <table className="w-full text-left text-sm">
        <thead className="bg-[var(--field-surface-muted)] text-[var(--erp-chart-caption)]">
          <tr>{['Employee', 'Department', 'Earning method', 'Payment schedule', 'Base rate'].map(label =>
            <th key={label} scope="col" className="whitespace-nowrap px-5 py-3 font-medium">{label}</th>)}
            {canManage && <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--erp-card-border)]">
          {entries.map(employee => <tr key={employee.id}>
            <th scope="row" className="min-w-40 px-5 py-3 text-left font-medium">{employee.name}
              <span className="block text-xs font-normal text-[var(--erp-chart-caption)]">{employee.designation}</span></th>
            <td className="px-5 py-3">{employee.department}</td>
            <td className="px-5 py-3">{EARNING_LABELS[employee.earningMethod]}</td>
            <td className="px-5 py-3">{SCHEDULE_LABELS[employee.paymentSchedule]}</td>
            <td className="whitespace-nowrap px-5 py-3 tabular-nums">{maskSensitiveValue(formatPayRate(employee.baseRate), canManage)}</td>
            {canManage && <td className="px-5 py-3"><div className="flex justify-end">
              <IconAction icon={Pencil} label={`Edit pay agreement for ${employee.name}`} hint="Edit pay agreement"
                className="text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]" onClick={() => setEmployeeId(employee.id)} />
            </div></td>}
          </tr>)}
          {!entries.length && <tr><td colSpan={canManage ? 6 : 5} className="p-6 text-center text-[var(--erp-chart-caption)]">No matching employees.</td></tr>}
        </tbody>
      </table>
    </Card>
    {canManage && editing && <PayAgreementDialog employee={editing} onClose={() => setEmployeeId(null)} />}
  </div>;
}

const earningBasis: Record<EarningMethod, string> = {
  monthly_salary: 'per month',
  daily_wage: 'per day',
  fixed_weekly: 'per week',
  theka_piece_rate: 'reference per accepted unit',
};

function PayAgreementDialog({ employee, onClose }: { employee: Employee; onClose: () => void }) {
  const { updatePayAgreement } = useErp();
  const id = useId();
  const [method, setMethod] = useState(employee.earningMethod);
  const [schedule, setSchedule] = useState(employee.paymentSchedule);
  const [rate, setRate] = useState(String(employee.baseRate));
  const [error, setError] = useState('');
  const proposedRate = Number(rate);
  const validRate = Number.isFinite(proposedRate) && proposedRate > 0;
  const changed = method !== employee.earningMethod || schedule !== employee.paymentSchedule || proposedRate !== employee.baseRate;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = updatePayAgreement(employee.id, method, schedule, proposedRate);
    if (result) setError(result.error);
    else onClose();
  }

  return <PayrollConfigDialog formId={id} title="Edit pay agreement" subtitle={employee.name + ' · ' + employee.department}
    saveLabel="Save pay agreement" error={error} onClose={onClose} onSubmit={save}
    preview={<PayrollPreview title="Agreement preview">
      <div className="rounded-lg border border-[var(--erp-card-border)] bg-white p-4 dark:bg-surface">
        <p className="text-xs text-[var(--erp-chart-caption)]">Base rate</p>
        <p className="mt-1 break-words text-2xl font-semibold tabular-nums">{validRate ? formatPayRate(proposedRate) : '—'}</p>
        <p className="text-sm text-[var(--erp-chart-caption)]">{earningBasis[method]}</p>
      </div>
      <dl className="mt-2 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Earns by">{EARNING_LABELS[method]}</PayrollPreviewRow>
        <PayrollPreviewRow label="Payment schedule">{SCHEDULE_LABELS[schedule]}</PayrollPreviewRow>
      </dl>
      {changed && <div className="mt-2 border-t border-[var(--erp-card-border)] pt-3 text-xs leading-relaxed">
        <p className="font-semibold">Currently saved</p>
        <p className="mt-1 text-[var(--erp-chart-caption)]">
          {formatPayRate(employee.baseRate)} {earningBasis[employee.earningMethod]} · {SCHEDULE_LABELS[employee.paymentSchedule]}
        </p>
      </div>}
      <p className="mt-3 border-t border-[var(--erp-card-border)] pt-3 text-xs leading-relaxed text-[var(--erp-chart-caption)]">
        {method === 'theka_piece_rate'
          ? 'The employee’s agreement records this reference rate. Production wages use the effective piece rate for the model.'
          : 'Saving updates the employee’s agreement and the base rate shown in Salary & Wage Payroll.'}
      </p>
    </PayrollPreview>}>
    <PayrollFormSection title="Earnings" icon={Banknote}>
      <div className="space-y-1 text-sm font-medium">
        <label htmlFor="pay-agreement-method">Earning method</label>
        <SearchableDropdown id="pay-agreement-method" value={method} onChange={value => setMethod(value as EarningMethod)}
          options={Object.entries(EARNING_LABELS).map(([value, label]) => ({ value, label }))} />
      </div>
      <label className="block space-y-1 text-sm font-medium">Base rate (PKR)
        <input name="rate" type="number" step="0.01" min="0.01" value={rate} onChange={event => setRate(event.target.value)}
          className={inputClass} required />
      </label>
    </PayrollFormSection>
    <PayrollFormSection title="Payment timing" icon={CalendarClock}>
      <div className="space-y-1 text-sm font-medium">
        <label htmlFor="pay-agreement-schedule">Payment schedule</label>
        <SearchableDropdown id="pay-agreement-schedule" value={schedule} onChange={value => setSchedule(value as PaymentSchedule)}
          options={Object.entries(SCHEDULE_LABELS).map(([value, label]) => ({ value, label }))} />
      </div>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
