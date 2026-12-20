'use client';

import { CrewsView } from './CrewsView';
import { useErp } from '@/lib/erp-store';
import { WorkListsView } from './WorkListsView';
import { AttendanceView } from './AttendanceView';
import { EmployeesView } from './EmployeesView';
import { PayAgreementsView } from './PayAgreementsView';
import { PieceRatesView } from './PieceRatesView';
import { ShiftsView } from './ShiftsView';
import { ThursdayThekaView } from './ThursdayThekaView';

export function HrPayrollView() {
  const { route } = useErp();
  if (route.subpage === 'employees') return <EmployeesView />;
  if (route.subpage === 'departments_operations') return <WorkListsView />;
  if (route.subpage === 'attendance') return <AttendanceView />;
  if (route.subpage === 'shifts_leave') return <ShiftsView />;
  if (route.subpage === 'pay_agreements') return <PayAgreementsView key="agreements" />;
  if (route.subpage === 'piece_rates') return <PieceRatesView />;
  if (route.subpage === 'crews') return <CrewsView />;
  if (route.subpage === 'other_payroll') return <PayAgreementsView key="wages" wagesOnly />;
  return <ThursdayThekaView />;
}
