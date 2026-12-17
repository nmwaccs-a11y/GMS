import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialSeedData } from './erp-seed';
import { buildEmployee, productionCrews } from './employee-records';
import { applyPieceRate, batchPieceRate } from './piece-rates';
import { DEFAULT_OPERATIONS, departmentList, operationList, saveDepartment, saveWorkOperation } from './work-lists';

const base = { designation: 'Karigar', shift: 'Unassigned', status: 'active' as const, earningMethod: 'theka_piece_rate' as const,
  paymentSchedule: 'weekly_thursday' as const, baseRate: 1, phone: '', cnic: '', bankName: '', bankAccount: '', startDate: '2026-12-01' };

test('a new department with a production stage lets its crews post that stage', () => {
  const data = createInitialSeedData();
  const departments = saveDepartment(data, { name: '  Washing machine   assembly ', stage: 'assembly', status: 'active' }, 'dept-wm');
  assert.equal(departments.find(entry => entry.id === 'dept-wm')?.name, 'Washing machine assembly');
  assert.equal(departments.length, departmentList(data).length + 1, 'the first save keeps the default departments');

  const worker = buildEmployee([], { ...base, name: 'Bilal', department: 'Washing machine assembly', crewName: 'Bilal line' }, 'e1', undefined, undefined, departments);
  const packer = buildEmployee([worker], { ...base, name: 'Zahid', department: 'Store & Dispatch', crewName: 'Zahid crew' }, 'e2', undefined, undefined, departments);
  assert.deepEqual(productionCrews([worker, packer], 'assembly', departments).map(crew => crew.name), ['Bilal line']);
  assert.deepEqual(productionCrews([worker, packer], 'winding', departments), []);

  assert.throws(() => buildEmployee([], { ...base, name: 'X', department: 'Paint shop' }, 'e3', undefined, undefined, departments), /department/);
  const inactive = departments.map(entry => entry.id === 'dept-wm' ? { ...entry, status: 'inactive' as const } : entry);
  assert.throws(() => buildEmployee([], { ...base, name: 'Y', department: 'Washing machine assembly' }, 'e4', undefined, undefined, inactive), /department/);
  assert.equal(buildEmployee([worker], { ...base, name: 'Bilal', department: 'Washing machine assembly' }, 'e1', worker, undefined, inactive).department,
    'Washing machine assembly', 'an employee keeps an inactive department on edit');
});

test('department and operation names are unique and cannot change once used', () => {
  const data = createInitialSeedData();
  assert.throws(() => saveDepartment(data, { name: 'motor winding', stage: 'winding', status: 'active' }, 'dup'), /already exists/);
  assert.throws(() => saveDepartment(data, { name: '', stage: 'none', status: 'active' }, 'blank'), /name/);
  const winding = departmentList(data).find(entry => entry.name === 'Motor Winding')!;
  assert.ok(data.employees.some(employee => employee.department === 'Motor Winding'));
  assert.throws(() => saveDepartment(data, { name: 'Winding hall', stage: 'winding', status: 'active' }, winding.id), /in use/);
  const renamed = saveDepartment(data, { name: 'Motor Winding', stage: 'winding', status: 'inactive' }, winding.id);
  assert.equal(renamed.find(entry => entry.id === winding.id)?.status, 'inactive', 'stage and status can change while in use');

  const unused = operationList(data).find(entry => !data.pieceRates.some(rule => rule.operation === entry.name)
    && !data.thekaLines.some(line => line.operation === entry.name));
  if (unused) assert.equal(saveWorkOperation(data, { name: 'Renamed op', stage: 'none', status: 'active' }, unused.id)
    .find(entry => entry.id === unused.id)?.name, 'Renamed op');
});

test('a batch pays every active operation of its stage at the rate in force', () => {
  const data = createInitialSeedData();
  assert.equal(batchPieceRate(data, 'assembly', 'item-fan-56d', '2026-12-01'), 120, 'default lists keep the existing rate');
  const workOperations = saveWorkOperation(data, { name: 'Blade fitting', stage: 'assembly', status: 'active' }, 'op-blade-fit');
  let next: typeof data = { ...data, workOperations };
  next = applyPieceRate(next, { operation: 'Blade fitting', modelCode: data.items.find(item => item.id === 'item-fan-56d')!.sku, ratePerGoodUnit: 15.5, effectiveFrom: '2026-12-01' }, 'r-blade');
  assert.equal(batchPieceRate(next, 'assembly', 'item-fan-56d', '2026-11-30'), 120, 'the new rate starts on its date');
  assert.equal(batchPieceRate(next, 'assembly', 'item-fan-56d', '2026-12-01'), 135.5);
  const paused = { ...next, workOperations: next.workOperations!.map(entry => entry.id === 'op-blade-fit' ? { ...entry, status: 'inactive' as const } : entry) };
  assert.equal(batchPieceRate(paused, 'assembly', 'item-fan-56d', '2026-12-01'), 120, 'inactive operations are not paid');
  assert.throws(() => applyPieceRate(data, { operation: 'Blade fitting', modelCode: 'X', ratePerGoodUnit: 1, effectiveFrom: '2026-12-01' }, 'r2'), /operation/);
  assert.equal(DEFAULT_OPERATIONS.filter(entry => entry.stage === 'assembly').length, 1);
});
