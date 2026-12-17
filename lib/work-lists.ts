import type { ErpSeedData } from './erp-seed';
import type { Department, WorkOperation, WorkStage } from './erp-types';

/**
 * Departments and piece-rate operations are owner-managed lists. Each entry has a production stage:
 * winding (sub-assembly), assembly (final assembly) or none. Employees and piece rates store the
 * entry's name, so a name that is in use cannot change.
 */
export const WORK_STAGES = ['winding', 'assembly', 'none'] as const satisfies readonly WorkStage[];
export const WORK_STAGE_LABELS: Record<WorkStage, string> = {
  winding: 'Sub-assembly (motor winding)', assembly: 'Final assembly', none: 'Not a production stage',
};

export const DEFAULT_DEPARTMENTS: Department[] = [
  { id: 'dept-motor-winding', name: 'Motor Winding', stage: 'winding', status: 'active' },
  { id: 'dept-fan-assembly', name: 'Fan Assembly', stage: 'assembly', status: 'active' },
  { id: 'dept-quality-packing', name: 'Quality & Packing', stage: 'assembly', status: 'active' },
  { id: 'dept-store-dispatch', name: 'Store & Dispatch', stage: 'none', status: 'active' },
  { id: 'dept-accounts-admin', name: 'Accounts & Admin', stage: 'none', status: 'active' },
];

export const DEFAULT_OPERATIONS: WorkOperation[] = [
  { id: 'op-motor-winding', name: 'Motor Winding', stage: 'winding', status: 'active' },
  { id: 'op-fan-assembly', name: 'Fan Assembly', stage: 'assembly', status: 'active' },
  { id: 'op-stator-varnishing', name: 'Stator Varnishing', stage: 'none', status: 'active' },
  { id: 'op-blade-balancing', name: 'Blade Balancing', stage: 'none', status: 'active' },
  { id: 'op-final-packing', name: 'Final Packing', stage: 'none', status: 'active' },
];

type ListData = Pick<ErpSeedData, 'departments' | 'workOperations'>;

export function departmentList(data: ListData): Department[] {
  return data.departments?.length ? data.departments : DEFAULT_DEPARTMENTS;
}

export function operationList(data: ListData): WorkOperation[] {
  return data.workOperations?.length ? data.workOperations : DEFAULT_OPERATIONS;
}

/** The stage of a department or operation by name. Unknown names are not a production stage. */
export function stageOf(list: { name: string; stage: WorkStage }[], name: string | undefined): WorkStage {
  return list.find(entry => entry.name === name)?.stage ?? 'none';
}

export type WorkListInput = Pick<Department, 'name' | 'stage' | 'status'>;

export function buildWorkListEntry<T extends Department | WorkOperation>(
  list: T[], input: WorkListInput, id: string, usedNames: Set<string>, noun: string,
): T[] {
  const existing = list.find(entry => entry.id === id);
  const name = input.name.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error(`Enter the ${noun} name.`);
  if (name.length > 50) throw new Error(`Keep the ${noun} name to 50 characters.`);
  if (!WORK_STAGES.includes(input.stage)) throw new Error('Choose the production stage.');
  if (input.status !== 'active' && input.status !== 'inactive') throw new Error('Choose active or inactive.');
  if (list.some(entry => entry.id !== id && entry.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`A ${noun} with this name already exists.`);
  }
  if (existing && existing.name !== name && usedNames.has(existing.name)) {
    throw new Error(`This ${noun} is in use, so its name cannot change. Add a new ${noun} instead.`);
  }
  const entry = { ...existing, id, name, stage: input.stage, status: input.status } as T;
  return existing ? list.map(item => item.id === id ? entry : item) : [...list, entry];
}

export function saveDepartment(data: ErpSeedData, input: WorkListInput, id: string): Department[] {
  const used = new Set(data.employees.map(employee => employee.department));
  return buildWorkListEntry(departmentList(data), input, id, used, 'department');
}

export function saveWorkOperation(data: ErpSeedData, input: WorkListInput, id: string): WorkOperation[] {
  const used = new Set([...data.pieceRates.map(rule => rule.operation), ...data.thekaLines.map(line => line.operation)]);
  return buildWorkListEntry(operationList(data), input, id, used, 'operation');
}
