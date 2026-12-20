import { batchLaborCost } from './cost-adjustments';
import type { ErpSeedData } from './erp-seed';
import type { CrewSplitAllocation, Employee, ProductionRun, ThekaPayrollLine, WorkerOutput } from './erp-types';

/**
 * Piecework pay by person. Each person in a crew is paid for the accepted units they made,
 * at the batch's piece rate. The crew is paid as one amount on Thursday, and that amount is
 * handed out by these units, never by a fixed share.
 */

const paise = (amount: number) => Math.round(amount * 100);

/** Splits a whole amount in paise by weights, so the parts always add back to the whole. */
function allocate(totalPaise: number, weights: number[]) {
  const sum = weights.reduce((total, weight) => total + weight, 0);
  if (!sum) return weights.map(() => 0);
  const exact = weights.map(weight => totalPaise * weight / sum);
  const parts = exact.map(value => Math.trunc(value));
  let remainder = totalPaise - parts.reduce((total, part) => total + part, 0);
  const order = exact.map((value, i) => ({ i, fraction: Math.abs(value - parts[i]) })).sort((a, b) => b.fraction - a.fraction);
  for (const { i } of order) {
    if (!remainder) break;
    parts[i] += Math.sign(remainder);
    remainder -= Math.sign(remainder);
  }
  return parts;
}

export const crewMembers = (employees: Employee[], crewId: string) => employees.filter(employee => employee.crewId === crewId);

/** Who made the batch's accepted units: what was entered, or the only person in a one-person crew. */
export function batchWorkerOutput(run: ProductionRun, employees: Employee[]): WorkerOutput[] | undefined {
  if (run.workerOutput?.length) return run.workerOutput;
  const members = crewMembers(employees, run.crewId);
  return members.length === 1 ? [{ employeeId: members[0].id, employeeName: members[0].name, goodQty: run.goodQty }] : undefined;
}

/** Why the entered units per person cannot be used for this batch, or undefined when they can. */
export function workerOutputIssue(rows: WorkerOutput[], goodQty: number, employees: Employee[], crewId: string): string | undefined {
  if (!rows.length) return 'Enter how many accepted units each person made.';
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.employeeId)) return 'Enter each person once.';
    seen.add(row.employeeId);
    const employee = employees.find(entry => entry.id === row.employeeId);
    if (!employee || employee.earningMethod !== 'theka_piece_rate') return 'Only piecework workers can be paid for units.';
    if (employee.crewId !== crewId) return `${employee.name} is not in this crew.`;
    if (!Number.isSafeInteger(row.goodQty) || row.goodQty < 0) return `Enter a whole number of units for ${employee.name}.`;
  }
  const total = rows.reduce((sum, row) => sum + row.goodQty, 0);
  if (total !== goodQty) return `The units per person add up to ${total}, but the batch has ${goodQty} accepted units. Make them match.`;
}

/** Cleans entered rows: drops people with no units and fills in names. */
export function normalizeWorkerOutput(rows: Pick<WorkerOutput, 'employeeId' | 'goodQty'>[] | undefined, employees: Employee[]): WorkerOutput[] | undefined {
  const kept = (rows ?? []).filter(row => row.goodQty > 0).map(row => ({
    employeeId: row.employeeId, goodQty: row.goodQty, employeeName: employees.find(entry => entry.id === row.employeeId)?.name ?? row.employeeId,
  }));
  return kept.length ? kept : undefined;
}

/** Each person's pay for one batch, by the units they made. */
export function batchWorkerPay(data: ErpSeedData, run: ProductionRun) {
  const rows = batchWorkerOutput(run, data.employees);
  if (!rows) return undefined;
  const parts = allocate(paise(batchLaborCost(data, run).total), rows.map(row => row.goodQty));
  return rows.map((row, i) => ({ ...row, pay: parts[i] / 100 }));
}

/** Batches of a weekly crew line whose units have not been given to people yet. */
export function unassignedBatches(data: ErpSeedData, line: Pick<ThekaPayrollLine, 'batchNumbers'>) {
  return line.batchNumbers.map(number => data.productionRuns.find(run => run.batchNumber === number))
    .filter((run): run is ProductionRun => !!run && !batchWorkerOutput(run, data.employees));
}

/**
 * How a crew's weekly pay is handed out: each person gets the pay for the units they made.
 * A bonus or deduction on the crew's week is shared in proportion to what each person earned.
 */
export function thekaWorkerPay(data: ErpSeedData, line: ThekaPayrollLine): CrewSplitAllocation[] {
  if (line.crewSplits) return line.crewSplits;
  const people = new Map<string, { units: number; gross: number; name: string }>();
  for (const number of line.batchNumbers) {
    const run = data.productionRuns.find(entry => entry.batchNumber === number);
    const pay = run && batchWorkerPay(data, run);
    if (!pay) return [];
    for (const row of pay) {
      const person = people.get(row.employeeId) ?? { units: 0, gross: 0, name: row.employeeName };
      people.set(row.employeeId, { ...person, units: person.units + row.goodQty, gross: Math.round((person.gross + row.pay) * 100) / 100 });
    }
  }
  const rows = [...people].filter(([, person]) => person.units > 0);
  const grossTotal = rows.reduce((sum, [, person]) => sum + paise(person.gross), 0);
  const adjustment = allocate(paise(line.netPay) - grossTotal, rows.map(([, person]) => paise(person.gross)));
  return rows.map(([employeeId, person], i) => {
    const employee = data.employees.find(entry => entry.id === employeeId);
    return {
      employeeId, employeeCode: employee?.code ?? '', employeeName: employee?.name ?? person.name, designation: employee?.designation ?? '',
      units: person.units, splitPct: grossTotal ? Math.round(paise(person.gross) / grossTotal * 10000) / 100 : 0,
      grossShare: person.gross, netShare: (paise(person.gross) + adjustment[i]) / 100, bankAccount: '',
    };
  }).sort((a, b) => b.netShare - a.netShare);
}

/** Units made and pay earned by each person over a date range, from posted batches. */
export function workerEarnings(data: ErpSeedData, from: string, to: string) {
  const totals = new Map<string, { units: number; pay: number; batches: number }>();
  for (const run of data.productionRuns) {
    if (run.status !== 'posted' || run.date < from || run.date > to) continue;
    for (const row of batchWorkerPay(data, run) ?? []) {
      const total = totals.get(row.employeeId) ?? { units: 0, pay: 0, batches: 0 };
      totals.set(row.employeeId, { units: total.units + row.goodQty, pay: Math.round((total.pay + row.pay) * 100) / 100, batches: total.batches + 1 });
    }
  }
  return totals;
}
