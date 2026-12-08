import type { EarningMethod, Employee, PaymentSchedule, UserRole, WorkShift } from './erp-types';
import { formatPKR } from './erp-engine';
import { resolveShift } from './work-shifts';
import { checkDate } from './procurement';

export const EMPLOYEE_DEPARTMENTS = [
  'Motor Winding', 'Fan Assembly', 'Quality & Packing', 'Store & Dispatch', 'Accounts & Admin',
] as const satisfies readonly Employee['department'][];
export const EMPLOYEE_STATUSES = ['active', 'on_leave'] as const satisfies readonly Employee['status'][];
export const EARNING_METHODS = ['monthly_salary', 'daily_wage', 'fixed_weekly', 'theka_piece_rate'] as const;
export const PAYMENT_SCHEDULES = ['monthly', 'weekly_thursday', 'bi_weekly'] as const;

export const EARNING_LABELS: Record<EarningMethod, string> = {
  monthly_salary: 'Monthly Salary',
  daily_wage: 'Daily Wages',
  fixed_weekly: 'Fixed Weekly Wages',
  theka_piece_rate: 'Theka (Piece Rate)',
};

export const SCHEDULE_LABELS: Record<PaymentSchedule, string> = {
  monthly: 'Monthly (1st of Month)',
  weekly_thursday: 'Weekly — Every Thursday',
  bi_weekly: 'Bi-Weekly',
};

export function formatPayRate(rate: number) {
  return Number.isInteger(rate) ? formatPKR(rate) : 'PKR ' + rate.toLocaleString('en-PK', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
}

export type NewEmployee = Omit<Employee, 'id' | 'code' | 'crewId' | 'crewName' | 'crewSplitPct' | 'startDate'> & {
  startDate: string;
};

export function canAddEmployee(role: UserRole) {
  return role === 'owner_admin' || role === 'accounts_officer';
}

export function buildEmployee(employees: Employee[], input: NewEmployee, id: string, existing?: Employee, shifts?: WorkShift[]): Employee {
  const name = input.name.trim();
  const designation = input.designation.trim();
  const phone = input.phone.trim();
  const cnic = input.cnic.trim().replace(/[\s-]/g, '');
  const bankName = input.bankName.trim();
  const bankAccount = input.bankAccount.trim();
  if (!name || !designation) throw new Error('Enter the employee’s full name and job title.');
  if (!EMPLOYEE_DEPARTMENTS.includes(input.department) || !EMPLOYEE_STATUSES.includes(input.status)) {
    throw new Error('Choose a department and employment status.');
  }
  const shift = resolveShift(shifts, input.shift);
  if (input.shift !== 'Unassigned' && !shift) throw new Error('Choose an existing shift or leave it unassigned.');
  if (!EARNING_METHODS.includes(input.earningMethod) || !PAYMENT_SCHEDULES.includes(input.paymentSchedule)) {
    throw new Error('Choose an earning method and payment schedule.');
  }
  if (input.startDate || !existing) checkDate(input.startDate);
  if (input.baseRate !== existing?.baseRate && (!Number.isFinite(input.baseRate) || input.baseRate <= 0 ||
      !Number.isSafeInteger(Math.round(input.baseRate * 100)) ||
      Math.abs(Math.round(input.baseRate * 100) - input.baseRate * 100) > 0.00001)) {
    throw new Error('Enter a base rate greater than zero, with up to two decimal places.');
  }
  if (phone && !/^(?=(?:\D*\d){7,15}\D*$)\+?[\d\s()-]+$/.test(phone)) throw new Error('Enter a valid phone number.');
  if (cnic && !/^\d{13}$/.test(cnic)) throw new Error('Enter a 13-digit CNIC.');
  if (cnic && employees.some(employee => employee.id !== id && employee.cnic.replace(/[\s-]/g, '') === cnic)) {
    throw new Error('An employee with this CNIC already exists.');
  }
  if (Boolean(bankName) !== Boolean(bankAccount)) throw new Error('Enter both the bank name and the account number, or leave both empty.');

  const sequence = employees.reduce((highest, employee) => {
    const match = /^GMS-(\d+)$/i.exec(employee.code);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 100);

  return {
    ...existing, ...input, id, code: existing?.code ?? 'GMS-' + (sequence + 1), name, designation, phone,
    startDate: input.startDate || undefined, shift: shift?.id ?? 'Unassigned',
    cnic: cnic ? cnic.replace(/^(\d{5})(\d{7})(\d)$/, '$1-$2-$3') : '',
    bankName, bankAccount,
  };
}
