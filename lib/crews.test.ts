import assert from 'node:assert/strict';
import test from 'node:test';
import { createInitialSeedData } from './erp-seed';
import { applyCrew, crewSummaries, removeCrew } from './crews';
import { weeklyThekaLines } from './theka-payroll';

const base = () => {
  const data = createInitialSeedData();
  // Settle every Thursday cycle so crew removal is not blocked by pay still due.
  return { ...data, productionRuns: data.productionRuns.map(run => run.status === 'draft' || run.status === 'pending_approval' ? { ...run, status: 'posted' as const } : run) };
};

test('crew members show the units they made and the pay they earned', () => {
  const data = createInitialSeedData();
  const crew = crewSummaries(data).find(entry => entry.id === 'crew-rasheed')!;
  assert.deepEqual(crew.members.map(member => [member.employee.id, member.units]), [['emp-01', 50], ['emp-02', 36], ['emp-03', 32]]);
  assert.equal(crew.members.reduce((sum, member) => sum + member.pay, 0), 19470);
  const none = crewSummaries(data, { from: '2027-01-01', to: '2027-01-31' }).find(entry => entry.id === 'crew-rasheed')!;
  assert.ok(none.members.every(member => member.units === 0 && member.pay === 0));
});

test('a crew can be created, renamed and given new members', () => {
  const data = base();
  const piece = data.employees.filter(employee => employee.earningMethod === 'theka_piece_rate');
  const [a, b] = piece;
  const made = applyCrew(data, { name: '  Night   line ', members: [{ employeeId: a.id }, { employeeId: b.id }] }, 'n1');
  assert.equal(made.crewId, 'crew-n1');
  assert.equal(made.name, 'Night line');
  const next = { ...data, employees: made.employees };
  const crew = crewSummaries(next).find(entry => entry.id === 'crew-n1')!;
  assert.deepEqual(new Set(crew.members.map(member => member.employee.id)), new Set([a.id, b.id]));

  const renamed = applyCrew(next, { crewId: 'crew-n1', name: 'Night shift line', members: [{ employeeId: a.id }] }, 'x');
  const after = renamed.employees;
  assert.equal(after.find(employee => employee.id === a.id)?.crewName, 'Night shift line');
  assert.equal(after.find(employee => employee.id === b.id)?.crewId, undefined, 'a person taken out of the crew leaves it');
});

test('crew rules are checked', () => {
  const data = base();
  const piece = data.employees.filter(employee => employee.earningMethod === 'theka_piece_rate');
  const salaried = data.employees.find(employee => employee.earningMethod !== 'theka_piece_rate')!;
  const taken = piece.find(employee => employee.crewName)!;
  assert.throws(() => applyCrew(data, { name: '', members: [{ employeeId: piece[0].id }] }, 'x'), /crew name/);
  assert.throws(() => applyCrew(data, { name: taken.crewName!.toUpperCase(), members: [{ employeeId: piece[0].id }] }, 'x'), /already exists/);
  assert.throws(() => applyCrew(data, { name: 'New', members: [] }, 'x'), /at least one/);
  assert.throws(() => applyCrew(data, { name: 'New', members: [{ employeeId: salaried.id }] }, 'x'), /piecework/);
  assert.throws(() => applyCrew(data, { name: 'New', members: [{ employeeId: piece[0].id }, { employeeId: piece[0].id }] }, 'x'), /only once/);
});

test('a crew with batches awaiting approval cannot be emptied', () => {
  const data = createInitialSeedData();
  const run = data.productionRuns.find(entry => entry.status === 'pending_approval') ?? { ...data.productionRuns[0], status: 'pending_approval' as const };
  const fixture = { ...data, productionRuns: [...data.productionRuns.filter(entry => entry.id !== run.id), run] };
  const member = fixture.employees.find(employee => employee.crewId === run.crewId)!;
  assert.throws(() => removeCrew(fixture, run.crewId), /waiting for approval/);
  const other = fixture.employees.find(employee => employee.earningMethod === 'theka_piece_rate' && employee.crewId !== run.crewId)!;
  assert.throws(() => applyCrew(fixture, { crewId: run.crewId, name: member.crewName!, members: [{ employeeId: other.id }] }, 'x'), /waiting for approval/);
});

test('moving the last people out of a crew with pay due is blocked', () => {
  const data = createInitialSeedData();
  const lines = weeklyThekaLines(data);
  const due = lines.find(line => line.paymentStatus === 'unpaid' && line.netPay > 0);
  assert.ok(due, 'the seed has Thursday pay due');
  const members = data.employees.filter(employee => employee.crewId === due.crewId);
  assert.throws(() => applyCrew(data, { name: 'Brand new crew', members: members.map(member => ({ employeeId: member.id })) }, 'x'), /nobody in it/);
  assert.throws(() => removeCrew(data, due.crewId), /Thursday pay/);
});
