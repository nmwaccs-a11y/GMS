import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialSeedData } from './erp-seed';
import { assignWorkerOutput, withWorkerOutput } from './production-records';
import { applyThekaAction, thekaApprovalIssue, weeklyThekaLines } from './theka-payroll';
import { batchWorkerPay, thekaWorkerPay, workerEarnings, workerOutputIssue } from './worker-output';

const actor = { id: 'c1', at: '2026-12-01T00:00:00Z', role: 'owner_admin' as const };

test('each person is paid for the units they made, not a share', () => {
  const data = createInitialSeedData();
  const run = data.productionRuns.find(entry => entry.batchNumber === 'WDG-2026-112')!;
  const pay = batchWorkerPay(data, run)!;
  assert.deepEqual(pay.map(row => [row.employeeId, row.goodQty, row.pay]), [['emp-01', 50, 8250], ['emp-02', 36, 5940], ['emp-03', 32, 5280]]);
  assert.equal(pay.reduce((sum, row) => sum + row.pay, 0), run.directLaborCost);
});

test('a one-person crew gets every unit without entering them', () => {
  const data = createInitialSeedData();
  const run = data.productionRuns.find(entry => entry.batchNumber === 'ASM-2026-087')!;
  assert.deepEqual(batchWorkerPay(data, run)!.map(row => [row.employeeId, row.goodQty]), [['emp-07', run.goodQty]]);
  assert.deepEqual(withWorkerOutput(data, run, true).workerOutput, [{ employeeId: 'emp-07', employeeName: 'Asif Javed', goodQty: run.goodQty }]);
});

test('units per person must be whole, in the crew and add up to the accepted count', () => {
  const { employees } = createInitialSeedData();
  assert.match(workerOutputIssue([], 10, employees, 'crew-rasheed') ?? '', /each person/);
  assert.match(workerOutputIssue([{ employeeId: 'emp-01', employeeName: '', goodQty: 4 }], 10, employees, 'crew-rasheed') ?? '', /add up to 4/);
  assert.match(workerOutputIssue([{ employeeId: 'emp-04', employeeName: '', goodQty: 10 }], 10, employees, 'crew-rasheed') ?? '', /not in this crew/);
  assert.match(workerOutputIssue([{ employeeId: 'emp-01', employeeName: '', goodQty: 2.5 }], 2.5, employees, 'crew-rasheed') ?? '', /whole number/);
  assert.equal(workerOutputIssue([{ employeeId: 'emp-01', employeeName: '', goodQty: 6 }, { employeeId: 'emp-02', employeeName: '', goodQty: 4 }], 10, employees, 'crew-rasheed'), undefined);
});

test('a multi-person batch cannot be submitted without units per person', () => {
  const data = createInitialSeedData();
  const run = { ...data.productionRuns.find(entry => entry.batchNumber === 'WDG-2026-112')!, workerOutput: undefined };
  assert.throws(() => withWorkerOutput(data, run, true), /each person/);
  assert.equal(withWorkerOutput(data, run, false).workerOutput, undefined, 'a draft can be saved without them');
});

test('Thursday pay is handed out by units, and a crew adjustment follows earnings', () => {
  const data = createInitialSeedData();
  const line = weeklyThekaLines(data).find(entry => entry.crewId === 'crew-rasheed')!;
  const people = thekaWorkerPay(data, { ...line, crewSplits: undefined, netPay: line.grossEarnings + 1000 });
  const byId = Object.fromEntries(people.map(row => [row.employeeId, row]));
  assert.equal(byId['emp-01'].units, 50);
  assert.equal(people.reduce((sum, row) => sum + row.netShare, 0), line.grossEarnings + 1000);
  assert.ok(Math.abs(byId['emp-01'].netShare - byId['emp-01'].grossShare - 1000 * 50 / 118) < 0.02, 'the bonus is shared by earnings');
});

test('approval waits until every batch has units per person, then freezes the pay', () => {
  const base = createInitialSeedData();
  const data = { ...base, productionRuns: base.productionRuns.map(run => run.batchNumber === 'ASM-2026-086' ? { ...run, workerOutput: undefined } : run),
    thekaLines: base.thekaLines.filter(line => line.crewId !== 'crew-imran') };
  const line = weeklyThekaLines(data).find(entry => entry.crewId === 'crew-imran')!;
  const today = line.payDate!;
  assert.match(thekaApprovalIssue(data, line, today) ?? '', /ASM-2026-086/);
  const run = data.productionRuns.find(entry => entry.batchNumber === 'ASM-2026-086')!;
  const fixed = assignWorkerOutput(data, run.id, [{ employeeId: 'emp-04', goodQty: 70 }, { employeeId: 'emp-05', goodQty: 45 }], actor);
  assert.equal(fixed.entryCorrections?.[0].reason, 'Units made by each person');
  const ready = weeklyThekaLines(fixed).find(entry => entry.crewId === 'crew-imran')!;
  assert.equal(thekaApprovalIssue(fixed, ready, today), undefined);
  const approved = applyThekaAction(fixed, { type: 'approve', payDate: today, lineIds: [ready.id] }, { ...actor, today });
  const frozen = approved.thekaLines.find(entry => entry.id === ready.id)!.crewSplits!;
  assert.deepEqual(frozen.map(row => [row.employeeId, row.units]), [['emp-04', 70], ['emp-05', 45]]);
  assert.throws(() => assignWorkerOutput(approved, run.id, [{ employeeId: 'emp-04', goodQty: 115 }], actor), /already approved/);
});

test('earnings per person add up over a period', () => {
  const data = createInitialSeedData();
  const totals = workerEarnings(data, '2026-11-01', '2026-11-30');
  assert.equal(totals.get('emp-04')?.units, 60);
  assert.equal(totals.get('emp-05')?.pay, 55 * 120);
});
