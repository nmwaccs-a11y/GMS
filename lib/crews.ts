import type { Employee, WorkStage } from './erp-types';
import type { ErpSeedData } from './erp-seed';
import { weeklyThekaLines } from './theka-payroll';
import { departmentList, stageOf } from './work-lists';
import { workerEarnings } from './worker-output';

/**
 * Production crews. A crew is the group of piecework employees that share a crew id;
 * production batches are posted against a crew. Each person is paid for the accepted units
 * they made in those batches, at the batch piece rate. There are no fixed shares of crew pay.
 */

export interface CrewMemberInput {
  employeeId: string;
}

export interface CrewInput {
  /** The crew being edited; leave empty to start a new crew. */
  crewId?: string;
  name: string;
  members: CrewMemberInput[];
}

export interface CrewSummary {
  id: string;
  name: string;
  /** Each person with the accepted units they made and the pay they earned in the chosen period. */
  members: { employee: Employee; units: number; pay: number }[];
  stages: Exclude<WorkStage, 'none'>[];
  batches: number;
  lastBatchDate?: string;
  /** Batches still to be approved; the crew cannot be removed while these are open. */
  openBatches: number;
  /** Thursday pay worked out for the crew but not yet paid. */
  unpaidPay: number;
}

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ');
const sameName = (a?: string, b?: string) => !!a && !!b && cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

/** Piecework employees who can be put in a crew. */
export function crewCandidates(data: Pick<ErpSeedData, 'employees'>) {
  return data.employees.filter(employee => employee.earningMethod === 'theka_piece_rate')
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function crewSummaries(data: ErpSeedData, period?: { from: string; to: string }): CrewSummary[] {
  const earnings = workerEarnings(data, period?.from ?? '0000-01-01', period?.to ?? '9999-12-31');
  const departments = departmentList(data);
  const unpaid = weeklyThekaLines(data).filter(line => line.paymentStatus === 'unpaid' && line.netPay > 0);
  const groups = new Map<string, Employee[]>();
  for (const employee of data.employees) {
    if (!employee.crewId) continue;
    groups.set(employee.crewId, [...(groups.get(employee.crewId) ?? []), employee]);
  }
  return [...groups].map(([id, members]) => {
    const runs = data.productionRuns.filter(run => run.crewId === id);
    const posted = runs.filter(run => run.status === 'posted');
    const stages = [...new Set(members.map(member => stageOf(departments, member.department)))]
      .filter((stage): stage is Exclude<WorkStage, 'none'> => stage !== 'none').sort().reverse();
    return {
      id, name: members[0].crewName || id,
      members: members.map(employee => ({ employee, units: earnings.get(employee.id)?.units ?? 0, pay: earnings.get(employee.id)?.pay ?? 0 }))
        .sort((a, b) => b.units - a.units || a.employee.name.localeCompare(b.employee.name)),
      stages,
      batches: posted.length,
      lastBatchDate: posted.reduce<string | undefined>((latest, run) => !latest || run.date > latest ? run.date : latest, undefined),
      openBatches: runs.filter(run => run.status === 'draft' || run.status === 'pending_approval').length,
      unpaidPay: unpaid.filter(line => line.crewId === id).reduce((sum, line) => sum + line.netPay, 0),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Creates a crew or changes its name and members. Returns the new employee list. */
export function applyCrew(data: ErpSeedData, input: CrewInput, newId: string): { employees: Employee[]; crewId: string; name: string } {
  const name = cleanName(input.name);
  if (!name) throw new Error('Enter a crew name.');
  if (name.length > 80) throw new Error('Keep the crew name to 80 characters.');
  const existing = input.crewId ? data.employees.filter(employee => employee.crewId === input.crewId) : [];
  if (input.crewId && !existing.length) throw new Error('This crew could not be found.');
  const clash = data.employees.find(employee => employee.crewId && employee.crewId !== input.crewId && sameName(employee.crewName, name));
  if (clash) throw new Error(`A crew called “${clash.crewName}” already exists. Choose another name or add these people to that crew.`);
  if (!input.members.length) throw new Error('Add at least one person to the crew.');
  const ids = new Set<string>();
  for (const member of input.members) {
    if (ids.has(member.employeeId)) throw new Error('A person can be added to the crew only once.');
    ids.add(member.employeeId);
    const employee = data.employees.find(entry => entry.id === member.employeeId);
    if (!employee) throw new Error('One of the chosen people could not be found.');
    if (employee.earningMethod !== 'theka_piece_rate') throw new Error(`${employee.name} is not paid by piecework, so cannot be in a crew.`);
  }

  const crewId = input.crewId ?? 'crew-' + newId;
  const removed = existing.filter(employee => !ids.has(employee.id));
  if (removed.length && removed.length === existing.length && data.productionRuns.some(run => run.crewId === crewId && (run.status === 'draft' || run.status === 'pending_approval'))) {
    throw new Error('This crew has batches waiting for approval. Keep at least one of its people until those batches are posted.');
  }
  // A crew emptied because its last people moved here must not leave pay or batches with nobody to share them.
  const emptied = [...new Set(input.members.map(member => data.employees.find(entry => entry.id === member.employeeId)?.crewId)
    .filter((id): id is string => !!id && id !== crewId))]
    .filter(id => data.employees.every(employee => employee.crewId !== id || ids.has(employee.id)));
  for (const id of emptied) {
    const other = data.employees.find(employee => employee.crewId === id)?.crewName ?? 'another crew';
    const blocker = crewBlocker(data, id);
    if (blocker) throw new Error(`This would leave ${other} with nobody in it, but it ${blocker}. Keep at least one person in ${other} until that is settled.`);
  }
  const employees = data.employees.map(employee => {
    if (ids.has(employee.id)) return { ...employee, crewId, crewName: name };
    if (employee.crewId === crewId) return { ...employee, crewId: undefined, crewName: undefined };
    return employee;
  });
  return { employees, crewId, name };
}

/** Why a crew cannot be left empty, or undefined when it can. */
function crewBlocker(data: ErpSeedData, crewId: string) {
  if (data.productionRuns.some(run => run.crewId === crewId && (run.status === 'draft' || run.status === 'pending_approval'))) return 'has batches waiting for approval';
  if (weeklyThekaLines(data).some(line => line.crewId === crewId && line.paymentStatus === 'unpaid' && line.netPay > 0)) return 'still has Thursday pay to be paid';
  return undefined;
}

/** Takes everyone out of a crew. Past batches keep the crew name they were posted under. */
export function removeCrew(data: ErpSeedData, crewId: string): Employee[] {
  if (!data.employees.some(employee => employee.crewId === crewId)) throw new Error('This crew could not be found.');
  const blocker = crewBlocker(data, crewId);
  if (blocker) throw new Error(`This crew ${blocker}. Settle that before removing the crew, so nothing is left with nobody to share it.`);
  return data.employees.map(employee => employee.crewId === crewId ? { ...employee, crewId: undefined, crewName: undefined } : employee);
}
