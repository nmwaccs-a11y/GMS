'use client';

import { useId, useState, type FormEvent } from 'react';
import { Banknote, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, ClipboardList, Pencil, RotateCcw } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, StatusLabel, inputClass } from '@/components/ui/Primitives';
import { GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass/glass-button-group';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { DateField } from '@/components/ui/DateField';
import { IconAction } from '@/components/ui/IconAction';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { formatPayRate } from '@/lib/employee-records';
import { getRolePermissions } from '@/lib/erp-engine';
import { useErp } from '@/lib/erp-store';
import type { ProductionRun, ThekaPayrollLine } from '@/lib/erp-types';
import { factoryDate, shiftDate } from '@/lib/procurement';
import { batchPayDate, thekaApprovalIssue, thekaCycleExceptions, thursdayOnOrAfter, type ThekaAction } from '@/lib/theka-payroll';
import { batchWorkerOutput, batchWorkerPay, crewMembers, thekaWorkerPay, unassignedBatches } from '@/lib/worker-output';
import { batchLaborCost } from '@/lib/cost-adjustments';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';

const dateFormat = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
function displayDate(date: string) { return dateFormat.format(new Date(date + 'T00:00:00Z')); }

type Dialog =
  | { type: 'details'; id: string }
  | { type: 'adjust' | 'pay' | 'reopen'; id: string }
  | { type: 'approve'; ids: string[] }
  | { type: 'resolve'; id: string };

export function ThursdayThekaView() {
  const { data, liveThekaLines, role, navigate } = useErp();
  const perms = getRolePermissions(role);
  const today = factoryDate();
  const current = thursdayOnOrAfter(today);
  const [payDate, setPayDate] = useState(() => liveThekaLines
    .filter(line => line.payDate && line.payDate <= today && line.paymentStatus === 'unpaid' && line.netPay > 0)
    .reduce((latest, line) => line.payDate! > latest ? line.payDate! : latest, '') || current);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const lines = liveThekaLines.filter(line => line.payDate === payDate);
  const exceptions = thekaCycleExceptions(data, payDate);
  const pendingBatches = data.productionRuns.filter(run => run.status === 'pending_approval' && batchPayDate(run.date) === payDate);
  const approvalIssues = new Map(lines.map(line => [line.id, thekaApprovalIssue(data, line, today)]));
  const approvable = lines.filter(line => !approvalIssues.get(line.id));
  const selected = dialog && 'id' in dialog ? lines.find(line => line.id === dialog.id) : undefined;
  const reviewing = dialog?.type === 'resolve' ? exceptions.find(entry => entry.id === dialog.id) : undefined;
  const approvalLines = dialog?.type === 'approve' ? lines.filter(line => dialog.ids.includes(line.id)) : [];
  const unpaid = lines.filter(line => line.paymentStatus === 'unpaid');
  const close = () => setDialog(null);
  const canManage = perms.canViewPayrollTotals;

  return <div className="space-y-5">
    <PageHeader title="Thursday piecework pay" subtitle="Review production earnings, approve weekly crew pay, and record payouts."
      actions={<>
        {canManage && <SecondaryButton type="button" onClick={() => navigate('finance', 'payments')}>Finance payments</SecondaryButton>}
        {perms.canApprovePayroll && <PrimaryButton type="button" disabled={!approvable.length}
          onClick={() => setDialog({ type: 'approve', ids: approvable.map(line => line.id) })}>
          <CheckCircle2 className="size-4" aria-hidden="true" /> Approve ready crews
        </PrimaryButton>}
      </>} />

    <Card className="flex flex-wrap items-center justify-between gap-4 p-4 sm:px-5">
      <div className="flex items-start gap-3">
        <CalendarDays className="mt-0.5 size-5 text-[var(--erp-chart-caption)]" aria-hidden="true" />
        <div>
          <h2 className="text-base font-semibold">Payday {displayDate(payDate)}</h2>
          <p className="mt-1 text-sm text-[var(--erp-chart-caption)]">
            Work from {displayDate(shiftDate(payDate, -7))} to {displayDate(shiftDate(payDate, -1))}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <label className="space-y-1 text-sm font-medium">Payday
          <DateField value={payDate} className={inputClass}
            onChange={event => { if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) setPayDate(thursdayOnOrAfter(event.target.value)); }} />
        </label>
        <GlassButtonGroup size="sm" aria-label="Move by pay week" className="glass-button mb-0.5 bg-surface">
          <GlassButtonGroupItem aria-label="Previous pay week" onClick={() => setPayDate(shiftDate(payDate, -7))}><ChevronLeft aria-hidden="true" /></GlassButtonGroupItem>
          <GlassButtonGroupItem onClick={() => setPayDate(current)}>Current cycle</GlassButtonGroupItem>
          <GlassButtonGroupItem aria-label="Next pay week" onClick={() => setPayDate(shiftDate(payDate, 7))}><ChevronRight aria-hidden="true" /></GlassButtonGroupItem>
        </GlassButtonGroup>
      </div>
    </Card>

    {canManage && <div className="grid gap-3 sm:grid-cols-3">
      {[
        ['Gross earnings', lines.reduce((total, line) => total + line.grossEarnings, 0)],
        ['Net pay', lines.reduce((total, line) => total + line.netPay, 0)],
        ['Unpaid this cycle', unpaid.reduce((total, line) => total + line.netPay, 0)],
      ].map(([label, value]) => <Card key={label} className="p-4">
        <h2 className="text-sm text-[var(--erp-chart-caption)]">{label}</h2>
        <p className="mt-1 text-xl font-semibold tabular-nums">{formatPayRate(Number(value))}</p>
      </Card>)}
    </div>}

    <Card className="overflow-x-auto">
      {lines.length ? <table className="w-full text-left text-sm">
        <thead className="bg-[var(--field-surface-muted)] text-[var(--erp-chart-caption)]">
          <tr>{['Crew', 'Accepted units', 'Gross earnings', 'Adjustment', 'Net pay', 'Status', 'Actions'].map(label =>
            <th key={label} scope="col" className="whitespace-nowrap px-4 py-3 font-medium last:text-right">{label}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-[var(--erp-card-border)]">
          {lines.map(line => {
            const status = line.paymentStatus !== 'unpaid' ? 'paid' : line.approvalStatus;
            const issue = approvalIssues.get(line.id);
            const canEdit = canManage && status === 'pending' && line.batchNumbers.length > 0;
            return <tr key={line.id}>
              <th scope="row" className="min-w-44 px-4 py-3 text-left font-medium">
                <button type="button" className="text-left font-semibold hover:underline" onClick={() => setDialog({ type: 'details', id: line.id })}>
                  {line.crewName}
                </button>
                <span className="mt-0.5 block text-xs font-normal text-[var(--erp-chart-caption)]">{line.operation} · {line.batchNumbers.length} batches</span>
              </th>
              <td className="px-4 py-3 tabular-nums">{line.approvedUnits.toLocaleString()}</td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums">{canManage ? formatPayRate(line.grossEarnings) : '—'}</td>
              <td className="whitespace-nowrap px-4 py-3 tabular-nums">{canManage && line.adjustments ? formatPayRate(line.adjustments) : '—'}</td>
              <td className="whitespace-nowrap px-4 py-3 font-semibold tabular-nums">{canManage ? formatPayRate(line.netPay) : 'Restricted'}</td>
              <td className="px-4 py-3">
                <StatusLabel status={status} label={status === 'paid' ? 'Paid' : status === 'approved' ? 'Approved' : 'Pending review'} />
                {line.paymentRef && <p className="mt-1 text-xs text-[var(--erp-chart-caption)]">{line.paymentRef} · {line.paidDate}</p>}
                {status === 'approved' && line.netPay === 0 && <p className="mt-1 text-xs text-[var(--erp-chart-caption)]">No payout due</p>}
                {status === 'pending' && issue && <p className="mt-1 min-w-32 text-xs text-[var(--erp-chart-caption)]">{issue}</p>}
              </td>
              <td className="px-4 py-3 align-top">
                <div className="flex items-center justify-end gap-2">
                  {status === 'pending' && canManage && unassignedBatches(data, line).length > 0 && <SecondaryButton type="button"
                    onClick={() => setDialog({ type: 'details', id: line.id })}>Enter units</SecondaryButton>}
                  {status === 'pending' && perms.canApprovePayroll && !issue && <SecondaryButton type="button"
                    onClick={() => setDialog({ type: 'approve', ids: [line.id] })}>Approve</SecondaryButton>}
                  {status === 'approved' && canManage && line.netPay > 0 && <PrimaryButton type="button"
                    onClick={() => setDialog({ type: 'pay', id: line.id })}><Banknote className="size-4" aria-hidden="true" /> Record payout</PrimaryButton>}
                  {status === 'approved' && perms.canApprovePayroll && line.approvedAt && <IconAction icon={RotateCcw}
                    label={`Reopen payroll for ${line.crewName}`} hint="Reopen payroll"
                    onClick={() => setDialog({ type: 'reopen', id: line.id })} />}
                  {canEdit && <IconAction icon={Pencil} label={`Edit adjustment for ${line.crewName}`} hint="Edit payroll adjustment"
                    className="text-[var(--accent-ink)] hover:bg-[var(--accent-soft)]" onClick={() => setDialog({ type: 'adjust', id: line.id })} />}
                </div>
              </td>
            </tr>;
          })}
        </tbody>
      </table> : <EmptyState title="No piecework earnings for this cycle" description="Posted production batches appear in the week they were completed." />}
    </Card>

    {(exceptions.length > 0 || pendingBatches.length > 0) && <Card className="space-y-3 p-4 sm:px-5">
      <h2 className="text-base font-semibold">Payroll exceptions</h2>
      {pendingBatches.filter(batch => !exceptions.some(entry => entry.affectedBatch === batch.batchNumber)).map(batch => (
        <div key={batch.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--erp-card-border)] p-3">
          <div><p className="text-sm font-medium">{batch.crewName}</p>
            <p className="mt-1 text-sm text-[var(--erp-chart-caption)]">{batch.batchNumber} is waiting for production approval.</p></div>
          <SecondaryButton type="button" onClick={() => navigate('production', 'production_runs', { selectedId: batch.id })}>Open batch</SecondaryButton>
        </div>
      ))}
      {exceptions.map(exception => {
        const batch = data.productionRuns.find(run => run.batchNumber === exception.affectedBatch);
        return <div key={exception.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--erp-card-border)] p-3">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium">{exception.crewName}</p>
            <p className="mt-1 text-sm text-[var(--erp-chart-caption)]">{exception.description}</p>
            {exception.resolved && <p className="mt-1 text-xs text-[var(--erp-success)]">Reviewed{exception.resolutionNote ? ' · ' + exception.resolutionNote : ''}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {batch && <SecondaryButton type="button"
              onClick={() => navigate('production', 'production_runs', { selectedId: batch.id })}>Open batch</SecondaryButton>}
            {exception.type === 'missing_rate' && !exception.resolved && <SecondaryButton type="button"
              onClick={() => navigate('hr_payroll', 'piece_rates')}>Open piece rates</SecondaryButton>}
            {canManage && !exception.resolved && exception.type !== 'unapproved_output' && <SecondaryButton type="button" onClick={() => setDialog({ type: 'resolve', id: exception.id })}>Review exception</SecondaryButton>}
          </div>
        </div>;
      })}
    </Card>}

    {dialog?.type === 'details' && selected && <CrewDetails line={selected} onClose={close} />}
    {dialog && dialog.type !== 'details' && (selected || reviewing || approvalLines.length > 0) &&
      <ThekaDialog dialog={dialog} line={selected} approvalLines={approvalLines} exceptionText={reviewing?.description}
        payDate={payDate} today={today} onClose={close} />}
  </div>;
}

function CrewDetails({ line, onClose }: { line: ThekaPayrollLine; onClose: () => void }) {
  const { data, role, navigate } = useErp();
  const perms = getRolePermissions(role);
  const canView = perms.canViewPayrollTotals;
  const locked = line.approvalStatus === 'approved' || line.paymentStatus !== 'unpaid';
  const canAssign = !locked && (perms.canApproveProduction || role === 'accounts_officer');
  const [editing, setEditing] = useState<string | null>(null);
  const people = thekaWorkerPay(data, line);
  const missing = unassignedBatches(data, line);
  const legacy = people.length > 0 && people.every(person => person.units === undefined);
  const adjusted = people.some(person => Math.abs(person.netShare - person.grossShare) >= 0.005);
  return <Modal open compact maxWidth="max-w-3xl" onClose={onClose} title={line.crewName}
    subtitle={line.payDate ? 'Payday ' + displayDate(line.payDate) : undefined}>
    <div className="space-y-4">
      <p className="text-sm text-[var(--erp-chart-caption)]">The crew is paid as one amount. Each person gets the pay for the accepted units they made, at the batch piece rate.</p>
      <PayrollFormSection title="Production batches" icon={ClipboardList}>
        {line.batchNumbers.length ? <ul className="divide-y divide-[var(--erp-card-border)]">
          {line.batchNumbers.map(number => {
            const batch = data.productionRuns.find(entry => entry.batchNumber === number);
            if (!batch) return <li key={number} className="py-2 text-sm">{number}</li>;
            const pay = batchWorkerPay(data, batch);
            return <li key={number} className="py-2.5 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" className="font-medium underline underline-offset-2"
                  onClick={() => { onClose(); navigate('production', 'production_runs', { selectedId: batch.id }); }}>{number}</button>
                <span className="text-[var(--erp-chart-caption)] tabular-nums">
                  {batch.goodQty} accepted · {formatPayRate(batch.pieceRate)} a unit{canView ? ' · ' + formatPayRate(batchLaborCost(data, batch).total) : ''}
                </span>
              </div>
              {editing === batch.id ? <WorkerOutputEditor batch={batch} onDone={() => setEditing(null)} />
                : pay ? <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {pay.map(row => <span key={row.employeeId} className="rounded-md bg-[var(--field-surface-muted)] px-2 py-0.5 text-xs tabular-nums">
                    {row.employeeName} <strong className="font-semibold">{row.goodQty}</strong>{canView ? ' · ' + formatPayRate(row.pay) : ''}
                  </span>)}
                  {canAssign && crewMembers(data.employees, batch.crewId).length > 1 && <button type="button"
                    className="text-xs font-medium text-[var(--erp-chart-caption)] underline underline-offset-2 hover:text-[var(--foreground)]"
                    onClick={() => setEditing(batch.id)}>Change</button>}
                </div>
                : <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded-md bg-warning-soft px-2 py-1.5 text-xs">
                  <span className="flex-1">Units made by each person are not entered yet, so this batch’s pay cannot be handed out.</span>
                  {canAssign && <SecondaryButton type="button" onClick={() => setEditing(batch.id)}>Enter units</SecondaryButton>}
                </div>}
            </li>;
          })}
        </ul> : <p className="text-sm text-[var(--erp-chart-caption)]">No posted batches for this crew in this cycle.</p>}
      </PayrollFormSection>
      {canView && <PayrollFormSection title={line.crewSplits ? 'Approved pay by units made' : 'Pay by units made'} icon={Banknote}>
        {people.length ? <table className="w-full text-left text-sm">
          <thead className="text-xs text-[var(--erp-chart-caption)]">
            <tr>
              <th scope="col" className="py-1.5 font-medium">Person</th>
              <th scope="col" className="py-1.5 text-right font-medium">{legacy ? 'Share' : 'Units'}</th>
              {adjusted && <th scope="col" className="py-1.5 text-right font-medium">Earned</th>}
              <th scope="col" className="py-1.5 text-right font-medium">Pay</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--erp-card-border)]">
            {people.map(person => <tr key={person.employeeId}>
              <th scope="row" className="py-2 font-medium">{person.employeeName}</th>
              <td className="py-2 text-right tabular-nums">{person.units ?? person.splitPct + '%'}</td>
              {adjusted && <td className="py-2 text-right tabular-nums">{formatPayRate(person.grossShare)}</td>}
              <td className="py-2 text-right font-semibold tabular-nums">{formatPayRate(person.netShare)}</td>
            </tr>)}
          </tbody>
          <tfoot className="border-t border-[var(--erp-card-border)] font-semibold">
            <tr>
              <th scope="row" className="py-2">Crew total</th>
              <td className="py-2 text-right tabular-nums">{legacy ? '' : people.reduce((sum, person) => sum + (person.units ?? 0), 0)}</td>
              {adjusted && <td className="py-2 text-right tabular-nums">{formatPayRate(people.reduce((sum, person) => sum + person.grossShare, 0))}</td>}
              <td className="py-2 text-right tabular-nums">{formatPayRate(people.reduce((sum, person) => sum + person.netShare, 0))}</td>
            </tr>
          </tfoot>
        </table> : <p className="text-sm text-[var(--erp-chart-caption)]">
          {missing.length ? `Enter the units each person made in ${missing.map(run => run.batchNumber).join(', ')} to see each person’s pay.` : 'No one has units to be paid for.'}
        </p>}
        {adjusted && <p className="text-xs text-[var(--erp-chart-caption)]">The crew’s bonus or deduction is shared in proportion to what each person earned.</p>}
        {legacy && <p className="text-xs text-[var(--erp-chart-caption)]">This week was approved before pay followed units, so it shows the shares used then.</p>}
        {line.adjustmentReason && <p className="text-sm text-[var(--erp-chart-caption)]">{line.adjustmentReason}</p>}
        {line.reopenReason && <p className="text-sm text-[var(--erp-chart-caption)]">Reopened: {line.reopenReason}</p>}
      </PayrollFormSection>}
    </div>
  </Modal>;
}

/** Enter how many accepted units each person made in one batch. */
function WorkerOutputEditor({ batch, onDone }: { batch: ProductionRun; onDone: () => void }) {
  const { data, saveWorkerOutput } = useErp();
  const current = batchWorkerOutput(batch, data.employees) ?? [];
  const members = crewMembers(data.employees, batch.crewId);
  const ids = [...new Set([...members.map(member => member.id), ...current.map(row => row.employeeId)])];
  const name = (id: string) => data.employees.find(employee => employee.id === id)?.name ?? current.find(row => row.employeeId === id)?.employeeName ?? id;
  const [units, setUnits] = useState<Record<string, string>>(() => Object.fromEntries(ids.map(id => [id, String(current.find(row => row.employeeId === id)?.goodQty ?? '')])));
  const [error, setError] = useState('');
  const total = ids.reduce((sum, id) => sum + (Number(units[id]) || 0), 0);
  const left = batch.goodQty - total;
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = saveWorkerOutput(batch.id, ids.map(id => ({ employeeId: id, goodQty: units[id] === '' ? 0 : Number(units[id]) })));
    if (result) setError(result.error); else onDone();
  }
  return <form onSubmit={save} className="mt-2 space-y-2 rounded-lg border border-[var(--erp-card-border)] p-3">
    <p className="text-xs font-medium">Accepted units made by each person</p>
    <div className="grid gap-2 sm:grid-cols-2">
      {ids.map(id => <label key={id} className="flex items-center justify-between gap-2 text-sm">
        <span className="truncate">{name(id)}</span>
        <input type="number" min="0" step="1" inputMode="numeric" value={units[id]} aria-label={'Units made by ' + name(id)}
          onChange={event => { setUnits(previous => ({ ...previous, [id]: event.target.value })); setError(''); }}
          className={inputClass + ' h-8 w-24 text-right tabular-nums'} />
      </label>)}
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className={'text-xs tabular-nums ' + (left ? 'text-[var(--erp-danger)]' : 'text-[var(--erp-chart-caption)]')}>
        {total} of {batch.goodQty} units{left > 0 ? ` · ${left} still to give` : left < 0 ? ` · ${-left} too many` : ' · all given'}
      </span>
      <span className="flex gap-2">
        <SecondaryButton type="button" onClick={onDone}>Cancel</SecondaryButton>
        <PrimaryButton type="submit">Save units</PrimaryButton>
      </span>
    </div>
    {error && <p role="alert" className="text-xs text-[var(--erp-danger)]">{error}</p>}
  </form>;
}

function ThekaDialog({ dialog, line, approvalLines, exceptionText, payDate, today, onClose }: {
  dialog: Exclude<Dialog, { type: 'details' }>; line?: ThekaPayrollLine; approvalLines: ThekaPayrollLine[];
  exceptionText?: string; payDate: string; today: string; onClose: () => void;
}) {
  const { saveThekaAction } = useErp();
  const id = useId();
  const [amount, setAmount] = useState(String(line?.adjustments ?? 0));
  const [reason, setReason] = useState(dialog.type === 'adjust' ? line?.adjustmentReason ?? '' : '');
  const [method, setMethod] = useState<'Cash' | 'Bank Transfer'>('Cash');
  const [date, setDate] = useState(today);
  const [error, setError] = useState('');
  const title = { adjust: 'Edit payroll adjustment', approve: 'Approve piecework payroll', pay: 'Record crew payout',
    reopen: 'Reopen payroll', resolve: 'Review payroll exception' }[dialog.type];
  const saveLabel = { adjust: 'Save adjustment', approve: 'Approve payroll', pay: 'Record payout',
    reopen: 'Reopen payroll', resolve: 'Mark reviewed' }[dialog.type];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let action: ThekaAction;
    if (dialog.type === 'approve') action = { type: 'approve', payDate, lineIds: dialog.ids };
    else if (dialog.type === 'resolve') action = { type: 'resolve', payDate, exceptionId: dialog.id, reason };
    else if (dialog.type === 'adjust') action = { type: 'adjust', payDate, lineId: dialog.id, amount: Number(amount), reason };
    else if (dialog.type === 'pay') action = { type: 'pay', payDate, lineId: dialog.id, method, date };
    else action = { type: 'reopen', payDate, lineId: dialog.id, reason };
    const result = saveThekaAction(action);
    if (result) setError(result.error);
    else onClose();
  }

  return <PayrollConfigDialog formId={id} title={title} subtitle={line?.crewName ?? 'Payday ' + displayDate(payDate)}
    saveLabel={saveLabel} error={error} onClose={onClose} onSubmit={submit}
    preview={<PayrollPreview title={dialog.type === 'resolve' ? 'Exception' : 'Payroll preview'}>
      {exceptionText ? <p className="text-sm leading-relaxed text-[var(--erp-chart-caption)]">{exceptionText}</p> : <dl className="divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="Payday">{displayDate(payDate)}</PayrollPreviewRow>
        {line && <PayrollPreviewRow label="Gross earnings">{formatPayRate(line.grossEarnings)}</PayrollPreviewRow>}
        {dialog.type === 'approve' && approvalLines.map(entry => <PayrollPreviewRow key={entry.id} label={entry.crewName}>
          {formatPayRate(entry.netPay)}
        </PayrollPreviewRow>)}
        <PayrollPreviewRow label="Net pay">{formatPayRate(dialog.type === 'approve'
          ? approvalLines.reduce((sum, entry) => sum + entry.netPay, 0)
          : dialog.type === 'adjust' ? (line?.grossEarnings ?? 0) + (Number(amount) || 0) : line?.netPay ?? 0)}</PayrollPreviewRow>
      </dl>}
    </PayrollPreview>}>
    <PayrollFormSection title={title} icon={dialog.type === 'pay' ? Banknote : ClipboardList}>
      {dialog.type === 'adjust' && <label className="block space-y-1 text-sm font-medium">Adjustment (PKR)
        <input type="number" value={amount} onChange={event => setAmount(event.target.value)} step="0.01" className={inputClass} required />
        <span className="block text-xs font-normal text-[var(--erp-chart-caption)]">Enter a positive amount for a bonus or a negative amount for a deduction.</span>
      </label>}
      {(dialog.type === 'adjust' || dialog.type === 'resolve' || dialog.type === 'reopen') && <label className="block space-y-1 text-sm font-medium">
        {dialog.type === 'resolve' ? 'Review outcome' : 'Reason'}
        <textarea value={reason} onChange={event => setReason(event.target.value)} rows={3} className={inputClass}
          required={dialog.type !== 'adjust' || Number(amount) !== 0} />
      </label>}
      {dialog.type === 'approve' && <p className="text-sm text-[var(--erp-chart-caption)]">
        Approval fixes each crew’s amount, production batches, and member split for this cycle.
      </p>}
      {dialog.type === 'pay' && <>
        <div className="space-y-1 text-sm font-medium">
          <label htmlFor="theka-payment-method">Payment method</label>
          <SearchableDropdown id="theka-payment-method" value={method} onChange={value => setMethod(value as 'Cash' | 'Bank Transfer')}
            options={[{ value: 'Cash', label: 'Cash' }, { value: 'Bank Transfer', label: 'Bank transfer' }]} />
        </div>
        <label className="block space-y-1 text-sm font-medium">Payment date
          <DateField value={date} min={payDate} max={today} onChange={event => setDate(event.target.value)} className={inputClass} required />
        </label>
        <p className="text-sm text-[var(--erp-chart-caption)]">Record the payout after disbursement. The ERP posts the payment voucher and journal in Finance.</p>
      </>}
    </PayrollFormSection>
  </PayrollConfigDialog>;
}
