import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialSeedData } from './erp-seed';
import { applyThekaAction, batchPayDate, lockedThekaBatch, thekaApprovalIssue, weeklyThekaLines } from './theka-payroll';

const actor = { id: 'test', role: 'owner_admin' as const, today: '2026-12-10', at: '2026-12-10T08:00:00Z' };

test('Thursday cycles keep production, approvals, and payouts scoped to the selected week', () => {
  const data = createInitialSeedData();
  const original = data.productionRuns.find(run => run.batchNumber === 'WDG-2026-112')!;
  const later = { ...original, id: 'later', date: '2026-12-03', batchNumber: 'WDG-2026-900' };
  const fixture = { ...data, productionRuns: [...data.productionRuns, later] };
  assert.equal(batchPayDate('2026-12-02'), '2026-12-03');
  assert.equal(batchPayDate('2026-12-03'), '2026-12-10');
  const payday = '2026-12-10';
  const line = weeklyThekaLines(fixture, payday).find(entry => entry.crewId === later.crewId)!;
  assert.deepEqual(line.batchNumbers, [later.batchNumber]);
  assert.ok(!weeklyThekaLines(fixture, '2026-11-26').some(entry => entry.batchNumbers.includes(later.batchNumber)));
  const pay = { type: 'pay' as const, payDate: payday, lineId: line.id, method: 'Cash' as const, date: payday };
  assert.throws(() => applyThekaAction(fixture, pay, actor), /approved, unpaid/);
  const adjusted = applyThekaAction(fixture, { type: 'adjust', payDate: payday, lineId: line.id, amount: 75.25, reason: 'Reviewed bonus' }, actor);
  const approved = applyThekaAction(adjusted, { type: 'approve', payDate: payday, lineIds: [line.id] }, actor);
  const frozen = weeklyThekaLines(approved, payday).find(entry => entry.id === line.id)!;
  assert.equal(frozen.netPay, later.directLaborCost + 75.25);
  assert.equal(Math.round(frozen.crewSplits!.reduce((sum, entry) => sum + entry.netShare, 0) * 100), Math.round(frozen.netPay * 100));
  assert.equal(lockedThekaBatch(approved, later), true);
  assert.equal(lockedThekaBatch(approved, original), false);
  const changed = { ...approved, productionRuns: approved.productionRuns.filter(run => run.id !== later.id), employees: [] };
  assert.deepEqual(weeklyThekaLines(changed, payday).find(entry => entry.id === line.id), frozen);
  const paid = applyThekaAction(approved, pay, { ...actor, id: 'pay' });
  assert.equal(paid.payments[0].amount, frozen.netPay);
  assert.equal(paid.payments[0].reconciled, false);
  assert.equal(paid.journalEntries[0].lines[0].debit, frozen.netPay);
  const account = (state: typeof data, code: string) => state.accounts.find(entry => entry.code === code)!.balance;
  assert.equal(account(paid, '1010'), Math.round((account(fixture, '1010') - frozen.netPay) * 100) / 100);
  assert.throws(() => applyThekaAction(paid, pay, actor), /approved, unpaid/);
  const reopened = applyThekaAction(approved, { type: 'reopen', payDate: payday, lineId: line.id, reason: 'Check adjustment' }, { ...actor, id: 'reopen' });
  assert.equal(account(reopened, '2110'), account(fixture, '2110'));
  assert.equal(lockedThekaBatch(reopened, later), false);
});

test('a pending batch or an unresolved exception blocks its crew and leaves unrelated crews approvable', () => {
  const data = createInitialSeedData();
  const payday = '2026-11-26';
  const lines = weeklyThekaLines(data, payday);
  const imran = lines.find(line => line.crewId === 'crew-imran')!;
  const asif = lines.find(line => line.crewId === 'crew-asif')!;
  assert.equal(thekaApprovalIssue(data, imran, actor.today), undefined);
  assert.match(thekaApprovalIssue(data, asif, actor.today) ?? '', /exceptions/);
  assert.match(thekaApprovalIssue(data, imran, '2026-11-25') ?? '', /still open/);
  const reviewed = applyThekaAction(data, { type: 'resolve', payDate: payday, exceptionId: 'ex-2', reason: 'Verified against the posted count' }, actor);
  assert.equal(thekaApprovalIssue(reviewed, asif, actor.today), undefined);
  const draft = { ...data.productionRuns.find(run => run.crewId === imran.crewId)!, id: 'draft', status: 'pending_approval' as const };
  assert.match(thekaApprovalIssue({ ...data, productionRuns: [...data.productionRuns, draft] }, imran, actor.today) ?? '', /waiting for approval/);
});

test('piece-rate employees form production crews and share Thursday pay', async () => {
  const { buildEmployee, productionCrews } = await import('./employee-records');
  const { thekaCrewSplit } = await import('./theka-payroll');
  const base = { designation: 'Karigar', shift: 'Unassigned', status: 'active' as const, earningMethod: 'theka_piece_rate' as const,
    paymentSchedule: 'weekly_thursday' as const, baseRate: 1, phone: '', cnic: '', bankName: '', bankAccount: '', startDate: '2026-12-01' };
  let employees = [buildEmployee([], { ...base, name: 'Rasheed', department: 'Motor Winding', crewName: 'Rasheed crew', crewSplitPct: 60 }, 'e1')];
  employees = [...employees, buildEmployee(employees, { ...base, name: 'Asad', department: 'Motor Winding', crewName: ' rasheed  CREW ' }, 'e2')];
  employees = [...employees, buildEmployee(employees, { ...base, name: 'Waqas', department: 'Motor Winding', crewName: 'Rasheed crew' }, 'e3')];
  employees = [...employees, buildEmployee(employees, { ...base, name: 'Imran', department: 'Fan Assembly', crewName: 'Imran line' }, 'e4')];
  assert.deepEqual(employees.map(row => row.crewId), ['crew-e1', 'crew-e1', 'crew-e1', 'crew-e4'], 'the same name, in any case or spacing, joins the crew');
  assert.deepEqual(productionCrews(employees, 'winding').map(crew => [crew.name, crew.members.length]), [['Rasheed crew', 3]]);
  assert.deepEqual(productionCrews(employees, 'assembly').map(crew => crew.name), ['Imran line']);
  const line = { crewId: 'crew-e1', grossEarnings: 1000, netPay: 1000 } as Parameters<typeof thekaCrewSplit>[0];
  assert.deepEqual(thekaCrewSplit(line, employees).map(row => row.netShare), [600, 200, 200], 'unset shares divide the remaining 40%');
  const salaried = buildEmployee(employees, { ...base, name: 'Asad', department: 'Motor Winding', earningMethod: 'monthly_salary', baseRate: 40000 }, 'e2', employees[1]);
  assert.equal(salaried.crewId, undefined, 'a salaried employee leaves the crew');
  const kept = buildEmployee(employees, { ...base, name: 'Waqas renamed', department: 'Motor Winding' }, 'e3', employees[2]);
  assert.equal(kept.crewId, 'crew-e1', 'an edit that does not mention the crew keeps it');
  assert.throws(() => buildEmployee(employees, { ...base, name: 'X', department: 'Motor Winding', crewName: 'Rasheed crew', crewSplitPct: 120 }, 'e9'), /between 0 and 100/);
});
