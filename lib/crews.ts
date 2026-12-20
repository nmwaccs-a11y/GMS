import type { Employee, WorkStage } from './erp-types';
import type { ErpSeedData } from './erp-seed';
import { weeklyThekaLines } from './theka-payroll';
import { departmentList, stageOf } from './work-lists';

/**
 * Production crews. A crew is the group of piecework employees that share a crew id;
 * production batches are posted against a crew and its Thursday pay is split among its members.
 */

export interface CrewMemberInput {
  employeeId: string;
  /** Share of crew pay in percent. Leave empty to split what is left of 100% equally. */
  sharePct?: number;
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
  members: { employee: Employee; sharePct: number; setShare: boolean }[];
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

/** Each member's share of crew pay in percent, the same way Thursday pay is split. */
export function crewShares(members: Pick<Employee, 'crewSplitPct'>[]): number[] {
  if (!members.length) return [];
  const set = members.reduce((sum, member) => sum + Math.max(0, member.crewSplitPct ?? 0), 0);
  const unset = members.filter(member => member.crewSplitPct === undefined).length;
  const weights = members.map(member => member.crewSplitPct === undefined ? Math.max(0, 100 - set) / unset : Math.max(0, member.crewSplitPct));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map(weight => Math.round((total ? weight / total : 1 / members.length) * 10000) / 100);
}

/** Piecework employees who can be put in a crew. */
export function crewCandidates(data: Pick<ErpSeedData, 'employees'>) {
  return data.employees.filter(employee => employee.earningMethod === 'theka_piece_rate')
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function crewSummaries(data: ErpSeedData): CrewSummary[] {
  const departments = departmentList(data);
  const unpaid = weeklyThekaLines(data).filter(line => line.paymentStatus === 'unpaid' && line.netPay > 0);
  const groups = new Map<string, Employee[]>();
  for (const employee of data.employees) {
    if (!employee.crewId) continue;
    groups.set(employee.crewId, [...(groups.get(employee.crewId) ?? []), employee]);
  }
  return [...groups].map(([id, members]) => {
    const shares = crewShares(members);
    const runs = data.productionRuns.filter(run => run.crewId === id);
    const posted = runs.filter(run => run.status === 'posted');
    const stages = [...new Set(members.map(member => stageOf(departments, member.department)))]
      .filter((stage): stage is Exclude<WorkStage, 'none'> => stage !== 'none').sort().reverse();
    return {
      id, name: members[0].crewName || id,
      members: members.map((employee, i) => ({ employee, sharePct: shares[i], setShare: employee.crewSplitPct !== undefined }))
        .sort((a, b) => b.sharePct - a.sharePct || a.employee.name.localeCompare(b.employee.name)),
      stages,
      batches: posted.length,
      lastBatchDate: posted.reduce<string | undefined>((latest, run) => !latest || run.date > latest ? run.date : latest, undefined),
      openBatches: runs.filter(run => run.status === 'draft' || run.status === 'pending_approval').length,
      unpaidPay: unpaid.filter(line => line.crewId === id).reduce((sum, line) => sum + line.netPay, 0),
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

/** Creates a crew or changes its name, members and pay shares. Returns the new employee list. */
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
    const share = member.sharePct;
    if (share !== undefined && (!Number.isFinite(share) || share < 0 || share > 100 || Math.round(share * 100) !== share * 100)) {
      throw new Error(`Enter ${employee.name}’s share as a number from 0 to 100, with up to two decimal places.`);
    }
  }
  const setTotal = input.members.reduce((sum, member) => sum + (member.sharePct ?? 0), 0);
  const allSet = input.members.every(member => member.sharePct !== undefined);
  if (allSet && Math.abs(setTotal - 100) > 0.001) throw new Error(`The shares add up to ${Math.round(setTotal * 100) / 100}%. Make them add up to 100%, or leave some empty to split the rest equally.`);
  if (!allSet && setTotal > 100.001) throw new Error(`The set shares add up to ${Math.round(setTotal * 100) / 100}%, which leaves nothing for the others. Lower them below 100%.`);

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
  const shares = new Map(input.members.map(member => [member.employeeId, member.sharePct]));
  const employees = data.employees.map(employee => {
    if (shares.has(employee.id)) return { ...employee, crewId, crewName: name, crewSplitPct: shares.get(employee.id) };
    if (employee.crewId === crewId) return { ...employee, crewId: undefined, crewName: undefined, crewSplitPct: undefined };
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
  return data.employees.map(employee => employee.crewId === crewId ? { ...employee, crewId: undefined, crewName: undefined, crewSplitPct: undefined } : employee);
}
