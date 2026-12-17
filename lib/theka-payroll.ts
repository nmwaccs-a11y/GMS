import { batchLaborCost } from './cost-adjustments';
import { requireFunds } from './cash-controls';
import { appendJournal, requireOpenDate } from './accounting-controls';
import type { ErpSeedData } from './erp-seed';
import type { AccountHead, CrewSplitAllocation, Employee, JournalEntry, JournalLine, ProductionRun, ThekaPayrollLine, UserRole } from './erp-types';
import { checkDate, documentNumber, shiftDate } from './procurement';
import { operationList } from './work-lists';

const legacyPayDate = '2026-11-26';
const payable = { accountCode: '2110', accountName: 'Thursday Theka Payroll Payable' };
const bonusAccount: AccountHead = { code: '6040', name: 'Piecework Bonuses', type: 'Expense', balance: 0 };
const deductionAccount: AccountHead = { code: '2190', name: 'Payroll Deductions Clearing', type: 'Liability', balance: 0 };
const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function thursdayOnOrAfter(date: string) {
  const weekday = new Date(date + 'T00:00:00Z').getUTCDay();
  return shiftDate(date, (4 - weekday + 7) % 7);
}

export function batchPayDate(date: string) {
  return thursdayOnOrAfter(shiftDate(date, 1));
}

function storedPayDate(data: ErpSeedData, line: ThekaPayrollLine) {
  if (line.payDate) return line.payDate;
  if (line.paidDate) return thursdayOnOrAfter(line.paidDate);
  const batch = data.productionRuns.find(run => line.batchNumbers.includes(run.batchNumber));
  return batch ? batchPayDate(batch.date) : legacyPayDate;
}

function isLocked(line: ThekaPayrollLine) {
  return line.approvalStatus === 'approved' || line.paymentStatus !== 'unpaid';
}

function hydrateLine(data: ErpSeedData, line: ThekaPayrollLine) {
  if (line.payDate) return line;
  const voucher = line.paymentRef && data.payments.find(entry => entry.voucherNo === line.paymentRef);
  const linkedBatches = voucher ? /\(([^)]+)\)$/.exec(voucher.linkedRef)?.[1] : undefined;
  return {
    ...line, payDate: storedPayDate(data, line), adjustmentBaseline: line.adjustments,
    netPay: voucher ? voucher.amount : line.netPay,
    batchNumbers: linkedBatches ? linkedBatches.split(',').map(batch => batch.trim()) : line.batchNumbers,
  };
}

export function weeklyThekaLines(data: ErpSeedData, payDate?: string) {
  const stored = data.thekaLines.map(line => hydrateLine(data, line));
  const lockedBatches = new Set(stored.filter(isLocked).flatMap(line => line.batchNumbers));
  const lines = new Map(stored.filter(line => !payDate || line.payDate === payDate).map(line => [line.payDate + ':' + line.crewId, line]));
  const groups = new Map<string, ProductionRun[]>();
  for (const run of data.productionRuns) {
    if (run.status !== 'posted' || lockedBatches.has(run.batchNumber)) continue;
    const date = batchPayDate(run.date);
    if (payDate && date !== payDate) continue;
    const key = date + ':' + run.crewId;
    const group = groups.get(key) ?? [];
    group.push(run);
    groups.set(key, group);
  }

  for (const [key, runs] of groups) {
    const existing = lines.get(key);
    if (existing && isLocked(existing)) continue;
    const first = runs[0];
    const date = batchPayDate(first.date);
    const operation = operationList(data).find(entry => entry.stage === first.stage && entry.status === 'active')?.name
      ?? (first.stage === 'winding' ? 'Motor Winding' : 'Fan Assembly');
    const crew = data.employees.find(employee => employee.crewId === first.crewId);
    const grossEarnings = money(runs.reduce((total, batch) => total + batchLaborCost(data, batch).total, 0));
    const approvedUnits = runs.reduce((total, batch) => total + batch.goodQty, 0);
    const adjustments = existing?.adjustments ?? 0;
    lines.set(key, {
      ...existing, id: existing?.id ?? `theka-${date}-${first.crewId}`, payDate: date,
      crewId: first.crewId, crewName: first.crewName, department: crew?.department ?? operation,
      operation, approvedUnits, grossEarnings, adjustments, netPay: money(grossEarnings + adjustments),
      rate: approvedUnits ? money(grossEarnings / approvedUnits) : 0,
      batchNumbers: runs.map(batch => batch.batchNumber).sort(),
      approvalStatus: 'pending', paymentStatus: 'unpaid',
    });
  }

  return [...lines].map(([key, line]) => isLocked(line) || groups.has(key) ? line : {
    ...line, approvedUnits: 0, grossEarnings: 0, netPay: line.adjustments, batchNumbers: [],
  }).sort((a, b) => a.crewName.localeCompare(b.crewName));
}

export function thekaCycleExceptions(data: ErpSeedData, payDate: string) {
  return data.thekaExceptions.filter(exception => {
    const batch = data.productionRuns.find(run => run.batchNumber === exception.affectedBatch);
    if (exception.type === 'unapproved_output' && batch?.status !== 'pending_approval') return false;
    return (batch ? batchPayDate(batch.date) : legacyPayDate) === payDate;
  });
}

export function lockedThekaBatch(data: ErpSeedData, run: ProductionRun, crewId = run.crewId) {
  return data.thekaLines.some(record => {
    if (!isLocked(record)) return false;
    const line = hydrateLine(data, record);
    return line.batchNumbers.includes(run.batchNumber) ||
      (line.crewId === crewId && line.payDate === batchPayDate(run.date));
  });
}

export function thekaCrewSplit(line: ThekaPayrollLine, employees: Employee[]): CrewSplitAllocation[] {
  if (line.crewSplits) return line.crewSplits;
  const crew = employees.filter(employee => employee.crewId === line.crewId);
  if (!crew.length) return [];
  // Members without a set share divide what the set shares leave of 100% equally.
  const set = crew.reduce((sum, employee) => sum + Math.max(0, employee.crewSplitPct ?? 0), 0);
  const unset = crew.filter(employee => employee.crewSplitPct === undefined).length;
  const weights = crew.map(employee => employee.crewSplitPct === undefined
    ? Math.max(0, 100 - set) / unset : Math.max(0, employee.crewSplitPct));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const shares = weights.map(weight => total ? weight / total : 1 / crew.length);
  function split(amount: number) {
    const cents = Math.round(Math.max(0, amount) * 100);
    const exact = shares.map(share => cents * share);
    const parts = exact.map(Math.floor);
    const remainder = cents - parts.reduce((sum, part) => sum + part, 0);
    const order = exact.map((part, i) => ({ i, fraction: part - parts[i] })).sort((a, b) => b.fraction - a.fraction);
    for (const entry of order.slice(0, remainder)) parts[entry.i]++;
    return parts.map(part => part / 100);
  }
  const gross = split(line.grossEarnings);
  const net = split(line.netPay);
  return crew.map((employee, i) => ({
    employeeId: employee.id, employeeCode: employee.code, employeeName: employee.name, designation: employee.designation,
    splitPct: money(shares[i] * 100), grossShare: gross[i], netShare: net[i], bankAccount: '',
  }));
}

export function thekaApprovalIssue(data: ErpSeedData, line: ThekaPayrollLine, today: string) {
  if (!line.payDate || today < line.payDate) return 'This pay cycle is still open.';
  if (isLocked(line)) return 'This crew’s weekly payroll is already approved.';
  if (!line.batchNumbers.length || line.grossEarnings <= 0) return 'No posted production earnings for this crew.';
  if (line.netPay < 0) return 'Deductions exceed this crew’s earnings.';
  if (thekaCycleExceptions(data, line.payDate).some(ex => !ex.resolved && ex.crewId === line.crewId)) {
    return 'Review this crew’s open payroll exceptions.';
  }
  if (data.productionRuns.some(run => run.crewId === line.crewId && run.status === 'pending_approval' && batchPayDate(run.date) === line.payDate)) {
    return 'This crew has production batches waiting for approval.';
  }
  if (!thekaCrewSplit(line, data.employees).length) return 'This crew has no members assigned for the pay split.';
}

export type ThekaAction =
  | { type: 'adjust'; payDate: string; lineId: string; amount: number; reason: string }
  | { type: 'approve'; payDate: string; lineIds: string[] }
  | { type: 'reopen'; payDate: string; lineId: string; reason: string }
  | { type: 'pay'; payDate: string; lineId: string; method: 'Cash' | 'Bank Transfer'; date: string }
  | { type: 'resolve'; payDate: string; exceptionId: string; reason: string };

function withLine(data: ErpSeedData, line: ThekaPayrollLine): ErpSeedData {
  return { ...data, thekaLines: [...data.thekaLines.filter(entry => entry.id !== line.id), line] };
}

function withJournal(data: ErpSeedData, id: string, date: string, sourceRef: string, description: string, lines: JournalLine[]) {
  const journal: JournalEntry = {
    id, entryNo: documentNumber('JV', date, data.journalEntries.map(entry => entry.entryNo)),
    date, sourceRef, description, category: 'payroll', lines,
  };
  return appendJournal(data, journal);
}

export function applyThekaAction(data: ErpSeedData, action: ThekaAction, actor: { id: string; role: UserRole; today: string; at: string }): ErpSeedData {
  const { role, today, id, at } = actor;
  if (role !== 'owner_admin' && role !== 'accounts_officer') throw new Error('Your role cannot change piecework payroll.');
  checkDate(action.payDate);
  if (thursdayOnOrAfter(action.payDate) !== action.payDate) throw new Error('Select a Thursday pay cycle.');

  if (action.type === 'resolve') {
    const exception = thekaCycleExceptions(data, action.payDate).find(entry => entry.id === action.exceptionId);
    if (!exception || exception.resolved) throw new Error('This exception is unavailable for review.');
    if (!action.reason.trim()) throw new Error('Enter the outcome of your review.');
    if (exception.type === 'unapproved_output') throw new Error('Finish reviewing the production batch to clear this exception.');
    return { ...data, thekaExceptions: data.thekaExceptions.map(entry => entry.id === exception.id ? {
      ...entry, resolved: true, resolutionNote: action.reason.trim(),
    } : entry) };
  }

  const lines = weeklyThekaLines(data, action.payDate);
  if (action.type === 'approve') {
    if (role !== 'owner_admin') throw new Error('An owner must approve payroll.');
    const selected = [...new Set(action.lineIds)].map(lineId => lines.find(line => line.id === lineId));
    if (!selected.length) throw new Error('Choose a crew to approve.');
    return selected.reduce((next, line) => {
      if (!line) throw new Error('A selected crew is unavailable.');
      const issue = thekaApprovalIssue(next, line, today);
      if (issue) throw new Error(line.crewName + '. ' + issue);
      const adjustment = money(line.adjustments - (line.adjustmentBaseline ?? 0));
      const ref = adjustment ? line.id + '-adjustment-' + id : undefined;
      const locked: ThekaPayrollLine = { ...line, approvalStatus: 'approved', approvedAt: at,
        crewSplits: thekaCrewSplit(line, next.employees), adjustmentJournalRef: ref };
      if (!ref) return withLine(next, locked);
      const offset = adjustment > 0 ? bonusAccount : deductionAccount;
      const amount = Math.abs(adjustment);
      const accounts = next.accounts.some(account => account.code === offset.code) ? next.accounts : [...next.accounts, offset];
      const journal = [
        { ...payable, debit: adjustment < 0 ? amount : 0, credit: adjustment > 0 ? amount : 0 },
        { accountCode: offset.code, accountName: offset.name, debit: adjustment > 0 ? amount : 0, credit: adjustment < 0 ? amount : 0 },
      ];
      return withJournal(withLine({ ...next, accounts }, locked), ref, today, ref, 'Piecework adjustment — ' + line.crewName, journal);
    }, data);
  }

  const line = lines.find(entry => entry.id === action.lineId);
  if (!line) throw new Error('This crew’s weekly payroll could not be found.');

  if (action.type === 'adjust') {
    if (isLocked(line)) throw new Error('Reopen the approved payroll before editing it.');
    if (!line.batchNumbers.length) throw new Error('Post production for this crew before recording an adjustment.');
    if (!Number.isFinite(action.amount) || !Number.isSafeInteger(Math.round(action.amount * 100)) || Math.abs(money(action.amount) - action.amount) > 0.000001) {
      throw new Error('Enter a valid adjustment with up to two decimal places.');
    }
    const netPay = money(line.grossEarnings + action.amount);
    if (netPay < 0) throw new Error('Deductions cannot exceed the crew’s earnings.');
    if (action.amount && !action.reason.trim()) throw new Error('Enter a reason for the adjustment.');
    const next = withLine(data, { ...line, adjustments: action.amount, netPay, adjustmentReason: action.reason.trim() });
    return { ...next, entryCorrections: [{
      id, at, role, collection: 'thekaLines', recordId: line.id, reason: action.reason.trim() || 'Adjustment cleared',
      before: { adjustments: line.adjustments, netPay: line.netPay }, after: { adjustments: action.amount, netPay },
    }, ...(next.entryCorrections ?? [])] };
  }

  if (action.type === 'reopen') {
    if (role !== 'owner_admin' || line.approvalStatus !== 'approved' || line.paymentStatus !== 'unpaid' || !line.approvedAt) {
      throw new Error('An owner can reopen an approved, unpaid cycle.');
    }
    if (!action.reason.trim()) throw new Error('Enter a reason for reopening this crew’s payroll.');
    const pending = withLine(data, { ...line, approvalStatus: 'pending', approvedAt: undefined,
      crewSplits: undefined, adjustmentJournalRef: undefined, reopenReason: action.reason.trim() });
    if (!line.adjustmentJournalRef) return pending;
    const original = data.journalEntries.find(entry => entry.sourceRef === line.adjustmentJournalRef);
    if (!original) throw new Error('The approval adjustment journal is missing. Review Finance before reopening.');
    return withJournal(pending, id, today, original.sourceRef + '-REV', 'Reopened piecework payroll — ' + line.crewName,
      original.lines.map(entry => ({ ...entry, debit: entry.credit, credit: entry.debit })));
  }

  if (line.approvalStatus !== 'approved' || line.paymentStatus !== 'unpaid' || line.paymentRef || line.netPay <= 0) {
    throw new Error('Only an approved, unpaid amount can be paid.');
  }
  checkDate(action.date);
  requireOpenDate(data, action.date);
  if (action.date < action.payDate || action.date > today) throw new Error('Enter a payment date from the payday through today.');
  if (action.method !== 'Cash' && action.method !== 'Bank Transfer') throw new Error('Choose cash or bank transfer.');
  const voucherNo = documentNumber('PV', action.date, data.payments.map(entry => entry.voucherNo));
  const currencyCode = action.method === 'Cash' ? '1010' : '1020';
  const currency = data.accounts.find(account => account.code === currencyCode);
  if (!currency || !data.accounts.some(account => account.code === payable.accountCode)) throw new Error('The payment accounts are unavailable.');
  const payment = {
    id, voucherNo, date: action.date, payeeType: 'thursday_theka' as const, payeeName: line.crewName,
    linkedRef: `THEKA-${action.payDate} (${line.batchNumbers.join(', ')})`, method: action.method, amount: line.netPay, reconciled: false,
  };
  const paid = withLine({ ...data, payments: [payment, ...data.payments] }, {
    ...line, paymentStatus: action.method === 'Cash' ? 'paid_cash' : 'paid_bank', paidDate: action.date, paymentRef: voucherNo,
  });
  return requireFunds(data, withJournal(paid, id + '-journal', action.date, voucherNo, 'Thursday piecework payout — ' + line.crewName, [
    { ...payable, debit: line.netPay, credit: 0 },
    { accountCode: currency.code, accountName: currency.name, debit: 0, credit: line.netPay },
  ]), action.date);
}
