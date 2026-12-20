'use client';

import { useId, useState, type FormEvent } from 'react';
import { Banknote, Landmark, UserRound } from '@/components/ui/icons';
import { Card, Modal, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { EARNING_LABELS, SCHEDULE_LABELS, productionCrews } from '@/lib/employee-records';
import { departmentList } from '@/lib/work-lists';
import { useErp } from '@/lib/erp-store';
import type { EarningMethod, Employee, PaymentSchedule } from '@/lib/erp-types';
import { resolveShift, shiftHoursLabel, workShifts } from '@/lib/work-shifts';
import { factoryDate } from '@/lib/procurement';

const rateLabels: Record<EarningMethod, string> = {
  monthly_salary: 'Monthly salary (PKR)',
  daily_wage: 'Daily wage (PKR)',
  fixed_weekly: 'Weekly wage (PKR)',
  theka_piece_rate: 'Reference rate per accepted unit (PKR)',
};

export function EmployeeFormDialog({ employee, onClose }: { employee?: Employee; onClose: () => void }) {
  const { data, saveEmployee } = useErp();
  const formId = useId();
  const [department, setDepartment] = useState<Employee['department'] | ''>(employee?.department ?? '');
  const [shift, setShift] = useState<Employee['shift']>(resolveShift(data.workShifts, employee?.shift)?.id ?? 'Unassigned');
  const [status, setStatus] = useState<Employee['status']>(employee?.status ?? 'active');
  const [earningMethod, setEarningMethod] = useState<EarningMethod>(employee?.earningMethod ?? 'monthly_salary');
  const [paymentSchedule, setPaymentSchedule] = useState<PaymentSchedule>(employee?.paymentSchedule ?? 'monthly');
  const [error, setError] = useState('');

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!department) {
      setError('Choose a department.');
      return;
    }
    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? '');
    const piecework = earningMethod === 'theka_piece_rate';
    const result = saveEmployee({
      name: value('name'), designation: value('designation'), phone: value('phone'),
      startDate: value('startDate'), cnic: value('cnic'), bankName: value('bankName'), bankAccount: value('bankAccount'),
      department, shift, status, earningMethod, paymentSchedule, baseRate: Number(value('baseRate')),
      crewName: piecework ? value('crewName') : '',
      crewSplitPct: piecework && value('crewSplitPct') !== '' ? Number(value('crewSplitPct')) : undefined,
    }, employee?.id);
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return (
    <Modal open onClose={onClose} title={employee ? 'Update employee' : 'Add employee'}
      subtitle={employee ? employee.name : 'Enter the employee’s details and pay agreement.'}
      maxWidth="max-w-5xl" compact
      footer={<div className="space-y-2">
        {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="ml-auto flex items-center gap-2">
            <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
            <button type="submit" form={formId} className={primaryBtnClass}>{employee ? 'Update employee' : 'Save employee'}</button>
          </div>
        </div>
      </div>}>
      <form id={formId} onSubmit={save} className="grid items-start gap-4 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <Card className="min-w-0">
          <div className="flex items-center gap-2.5 rounded-t-xl border-b border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] px-4 py-3 sm:px-5">
            <UserRound className="size-4 shrink-0" aria-hidden="true" />
            <h3 className="text-sm font-semibold">Employee details</h3>
          </div>
          <div className="space-y-4 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 text-sm font-medium sm:col-span-2">
                <span>Full name</span>
                <input name="name" defaultValue={employee?.name} className={inputClass} autoComplete="off" required maxLength={120} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Phone</span>
                <input name="phone" defaultValue={employee?.phone} type="tel" className={inputClass} placeholder="Optional" maxLength={30} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>CNIC</span>
                <input name="cnic" defaultValue={employee?.cnic} type="text" inputMode="numeric" className={inputClass} placeholder="Optional" maxLength={17} />
              </label>
            </div>
            <section aria-labelledby="employee-assignment" className="space-y-3 border-t border-[var(--erp-card-border)] pt-4">
              <h4 id="employee-assignment" className="text-sm font-semibold">Work assignment</h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Job title</span>
                  <input name="designation" defaultValue={employee?.designation} className={inputClass} required maxLength={100} />
                </label>
                <div className="space-y-1 text-sm font-medium">
                  <label htmlFor="new-employee-department">Department</label>
                  <SearchableDropdown id="new-employee-department" value={department} placeholder="Choose a department"
                    onChange={value => setDepartment(value as Employee['department'])}
                    options={departmentList(data).filter(entry => entry.status === 'active' || entry.name === employee?.department).map(entry => ({ value: entry.name, label: entry.name }))} />
                </div>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Start date</span>
                  <input name="startDate" type="date" className={inputClass} defaultValue={employee ? employee.startDate ?? '' : factoryDate()} required={!employee} />
                </label>
                <div className="space-y-1 text-sm font-medium">
                  <label htmlFor="new-employee-status">Employment status</label>
                  <SearchableDropdown id="new-employee-status" value={status}
                    onChange={value => setStatus(value as Employee['status'])}
                    options={[{ value: 'active', label: 'Active' }, { value: 'on_leave', label: 'On leave' }]} />
                </div>
                <div className="space-y-1 text-sm font-medium sm:col-span-2">
                  <label htmlFor="new-employee-shift">Shift <span className="font-normal text-[var(--erp-chart-caption)]">(optional)</span></label>
                  <SearchableDropdown id="new-employee-shift" value={shift}
                    onChange={value => setShift(value as Employee['shift'])}
                    options={[{ value: 'Unassigned', label: 'Unassigned' }, ...workShifts(data.workShifts).map(shift => ({ value: shift.id, label: shift.name, detail: shiftHoursLabel(shift) }))]} />
                </div>
              </div>
            </section>
          </div>
        </Card>

        <div className="min-w-0 space-y-4">
          <Card>
            <div className="flex items-center gap-2.5 rounded-t-xl border-b border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] px-4 py-3 sm:px-5">
              <Banknote className="size-4 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Pay agreement</h3>
            </div>
            <div className="grid gap-3 p-4 sm:p-5">
              <div className="space-y-1 text-sm font-medium">
                <label htmlFor="new-employee-earning">Earning method</label>
                <SearchableDropdown id="new-employee-earning" value={earningMethod}
                  onChange={value => {
                    const method = value as EarningMethod;
                    setEarningMethod(method);
                    if (!employee) setPaymentSchedule(method === 'monthly_salary' ? 'monthly' : 'weekly_thursday');
                  }}
                  options={Object.entries(EARNING_LABELS).map(([value, label]) => ({ value, label }))} />
              </div>
              <div className="space-y-1 text-sm font-medium">
                <label htmlFor="new-employee-schedule">Payment schedule</label>
                <SearchableDropdown id="new-employee-schedule" value={paymentSchedule}
                  onChange={value => setPaymentSchedule(value as PaymentSchedule)}
                  options={Object.entries(SCHEDULE_LABELS).map(([value, label]) => ({ value, label }))} />
              </div>
              <label className="block space-y-1 text-sm font-medium">
                <span>{rateLabels[earningMethod]}</span>
                <input name="baseRate" defaultValue={employee?.baseRate} type="number" min={employee?.baseRate === 0 ? 0 : 0.01} step="0.01" className={inputClass} required />
              </label>
              {earningMethod === 'theka_piece_rate' && <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <label className="block space-y-1 text-sm font-medium">
                  <span>Production crew</span>
                  <input name="crewName" list={formId + '-crews'} defaultValue={employee?.crewName} className={inputClass} maxLength={80}
                    placeholder="e.g. Rasheed winding crew" required />
                  <datalist id={formId + '-crews'}>
                    {productionCrews(data.employees).map(crew => <option key={crew.id} value={crew.name} />)}
                  </datalist>
                  <span className="block text-xs font-normal text-[var(--erp-chart-caption)]">Pick a crew or type a new name. Batches are posted against the crew and its Thursday pay is split among its members. See every crew in People & payroll → Crews.</span>
                </label>
                <label className="block space-y-1 text-sm font-medium">
                  <span>Share of crew pay (%)</span>
                  <input name="crewSplitPct" type="number" min="0" max="100" step="0.01" defaultValue={employee?.crewSplitPct} className={inputClass} placeholder="Equal" />
                  <span className="block text-xs font-normal text-[var(--erp-chart-caption)]">Blank shares equally.</span>
                </label>
              </div>}
            </div>
          </Card>

          <Card>
            <div className="flex items-center gap-2.5 rounded-t-xl border-b border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] px-4 py-3 sm:px-5">
              <Landmark className="size-4 shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold">Bank details</h3>
              <span className="ml-auto text-xs text-[var(--erp-chart-caption)]">Optional</span>
            </div>
            <div className="grid gap-3 p-4 sm:p-5">
              <label className="block space-y-1 text-sm font-medium">
                <span>Bank name</span>
                <input name="bankName" defaultValue={employee?.bankName} className={inputClass} maxLength={100} />
              </label>
              <label className="block space-y-1 text-sm font-medium">
                <span>Account number or IBAN</span>
                <input name="bankAccount" defaultValue={employee?.bankAccount} className={inputClass} maxLength={60} />
              </label>
            </div>
          </Card>
        </div>
      </form>
    </Modal>
  );
}
