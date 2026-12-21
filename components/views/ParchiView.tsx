'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { PeriodButton, PeriodNote, inPeriod, useListPeriod } from '@/components/ui/PeriodFilter';
import { Card, EmptyState, EntrySection, FieldError, Modal, PageHeader, PageTabs, RegisterSearch, RegisterToolbar, StatusLabel, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { PrimaryButton } from '@/components/ui/Glass';
import { Select } from '@/components/ui/Select';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { IconAction } from '@/components/ui/IconAction';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Banknote, CalendarClock, FileText, Plus, Wallet } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import { formatPKR } from '@/lib/erp-engine';
import { factoryDate } from '@/lib/procurement';
import type { Parchi, ParchiSettlement } from '@/lib/erp-types';
import {
  AGING_BUCKETS, PARCHI_STATUS_LABEL, daysBetween, moneyIn, parchiDaysOverdue, parchiOutstanding, parchiParty, parchiReminders,
  parchiReport, parchiSettled, parchiStatus,
} from '@/lib/parchi';
import { cn } from '@/lib/utils';

const th = 'whitespace-nowrap px-3.5 py-3 font-medium';
const plural = (count: number, word: string) => count + ' ' + word + (count === 1 ? '' : 's');
const td = 'px-3.5 py-3 align-middle';
const grid = 'grid gap-x-3 gap-y-3.5 sm:grid-cols-2';

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn('block min-w-0 space-y-1 text-sm font-medium', wide && 'sm:col-span-2')}>
    <span className="block">{label}</span>
    {children}
    {hint && <span className="block text-xs font-normal text-fg-3">{hint}</span>}
  </label>;
}

function addDays(date: string, days: number) {
  const value = new Date(date + 'T00:00:00Z');
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function canManage(role: string) {
  return role === 'owner_admin' || role === 'accounts_officer';
}

/** Status badge; an unpaid parchi past its due date reads as Overdue. */
export function ParchiStatusBadge({ parchi, today }: { parchi: Parchi; today: string }) {
  const status = parchiStatus(parchi);
  if (parchiDaysOverdue(parchi, today) > 0) return <StatusLabel status="overdue" label={status === 'partially_cleared' ? 'Overdue · partial' : 'Overdue'} />;
  const tone = { open: 'open', partially_cleared: 'partial', cleared: 'paid', cancelled: 'cancelled' }[status];
  return <StatusLabel status={tone} label={PARCHI_STATUS_LABEL[status]} />;
}

function DirectionLabel({ parchi }: { parchi: Pick<Parchi, 'direction'> }) {
  const received = parchi.direction === 'received';
  const Icon = received ? ArrowDownLeft : ArrowUpRight;
  return <span className={cn('inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium', received ? 'text-success' : 'text-fg-2')}>
    <Icon className="size-3.5" aria-hidden="true" />{received ? 'Received' : 'Issued'}
  </span>;
}

function Stat({ label, value, detail, icon: Icon, tone }: { label: string; value: string; detail?: string; icon: typeof Wallet; tone?: 'danger' | 'success' }) {
  return <Card className="p-4">
    <p className="flex items-center gap-1.5 text-[12.5px] font-medium text-fg-2"><Icon className="size-4 text-fg-3" aria-hidden="true" />{label}</p>
    <p className={cn('mt-2 text-xl font-semibold tabular-nums tracking-[-0.01em]', tone === 'danger' && 'text-danger', tone === 'success' && 'text-success')}>{value}</p>
    {detail && <p className="mt-0.5 text-xs text-fg-3">{detail}</p>}
  </Card>;
}

// ---------------------------------------------------------------------------
// Issue / receive form
// ---------------------------------------------------------------------------

function ParchiFormDialog({ direction, onClose }: { direction: Parchi['direction']; onClose: () => void }) {
  const { data, issueParchi } = useErp();
  const today = factoryDate();
  const [partyType, setPartyType] = useState<Parchi['partyType']>(direction === 'received' ? 'customer' : 'supplier');
  const [partyId, setPartyId] = useState('');
  const [issueDate, setIssueDate] = useState(today);
  const [dueDate, setDueDate] = useState(addDays(today, 30));
  const [error, setError] = useState('');
  const parties = (partyType === 'customer' ? data.dealers : data.suppliers).filter(party => party.status !== 'inactive');
  const received = direction === 'received';
  const formId = 'parchi-' + direction;

  function choose(id: string) {
    setPartyId(id);
    const party = parties.find(row => row.id === id);
    if (party?.paymentTermsDays) setDueDate(addDays(issueDate, party.paymentTermsDays));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (!partyId) { setError('Choose the ' + partyType + '.'); return; }
    const result = issueParchi({ direction, partyType, partyId, amount: Number(form.get('amount') || 0), issueDate, dueDate,
      slipNumber: String(form.get('slipNumber') ?? ''), notes: String(form.get('notes') ?? '') });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={received ? 'Receive a parchi' : 'Issue a parchi'}
    subtitle={received ? 'A slip from a customer or supplier promising to pay the factory.' : 'A slip from the factory promising to pay a supplier or customer.'}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
      <PrimaryButton type="submit" form={formId}>{received ? 'Save received parchi' : 'Issue parchi'}</PrimaryButton>
    </div>}>
    <form id={formId} onSubmit={submit} noValidate className="space-y-4">
      {error && <FieldError message={error} />}
      <EntrySection title={received ? 'Who gave the parchi' : 'Who the parchi is for'}>
        <PageTabs label="Party type" active={partyType} onChange={id => { setPartyType(id as Parchi['partyType']); setPartyId(''); setError(''); }}
          tabs={[{ id: 'customer', label: 'Customer' }, { id: 'supplier', label: 'Supplier' }]} />
        <div className="space-y-1">
          <label htmlFor={formId + '-party'} className="block text-sm font-medium">{partyType === 'customer' ? 'Customer' : 'Supplier'} *</label>
          <SearchableDropdown id={formId + '-party'} value={partyId} onChange={choose} placeholder={'Choose a ' + partyType}
            options={parties.map(party => ({ value: party.id, label: party.name, detail: party.code + ' · ' + party.city }))} />
        </div>
      </EntrySection>
      <EntrySection title="Parchi details">
        <div className={grid}>
          <Field label="Amount (PKR) *"><input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" className={inputClass} placeholder="0.00" /></Field>
          <Field label="Slip number" hint="The number written on the paper parchi, if any"><input name="slipNumber" className={inputClass} maxLength={40} /></Field>
          <Field label="Parchi date *"><input type="date" className={inputClass} value={issueDate} max={today} onChange={event => setIssueDate(event.target.value)} /></Field>
          <Field label="Due date *" hint={dueDate >= issueDate ? daysBetween(issueDate, dueDate) + ' days after the parchi date' : undefined}>
            <input type="date" className={inputClass} value={dueDate} min={issueDate} onChange={event => setDueDate(event.target.value)} />
          </Field>
          <Field label="Notes" wide><textarea name="notes" rows={2} className={inputClass} maxLength={300} /></Field>
        </div>
        <p className="text-xs text-fg-3">Saving a parchi does not move any money. The {received ? 'cash comes in' : 'cash goes out'} only when you record a settlement against it.</p>
      </EntrySection>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// Settlement form
// ---------------------------------------------------------------------------

function SettleDialog({ parchi, onClose }: { parchi: Parchi; onClose: () => void }) {
  const { data, settleParchiPayment } = useErp();
  const today = factoryDate();
  const outstanding = parchiOutstanding(parchi);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const party = parchiParty(data, parchi);
  const into = moneyIn(parchi);
  const entered = Number(amount);
  const after = Number.isFinite(entered) && entered > 0 && entered <= outstanding ? Math.round((outstanding - entered) * 100) / 100 : undefined;
  const formId = 'settle-' + parchi.id;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = settleParchiPayment({ parchiId: parchi.id, amount: entered, date: String(form.get('date')),
      method: String(form.get('method')) as ParchiSettlement['method'], reference: String(form.get('reference') ?? '') });
    if ('error' in result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} maxWidth="max-w-xl" title="Record settlement" subtitle={parchi.number + ' · ' + (party?.name ?? '')}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
      <PrimaryButton type="submit" form={formId}>{into ? 'Record money received' : 'Record money paid'}</PrimaryButton>
    </div>}>
    <form id={formId} onSubmit={submit} noValidate className="space-y-4">
      {error && <FieldError message={error} />}
      <dl className="grid grid-cols-3 gap-2 rounded-lg bg-surface-2 p-3 text-sm">
        <div><dt className="text-xs text-fg-3">Parchi amount</dt><dd className="font-semibold tabular-nums">{formatPKR(parchi.amount)}</dd></div>
        <div><dt className="text-xs text-fg-3">Settled</dt><dd className="font-semibold tabular-nums">{formatPKR(parchiSettled(parchi))}</dd></div>
        <div><dt className="text-xs text-fg-3">Outstanding</dt><dd className="font-semibold tabular-nums text-accent-ink">{formatPKR(outstanding)}</dd></div>
      </dl>
      <div className={grid}>
        <Field label="Amount (PKR) *">
          <input type="number" min="0.01" max={outstanding} step="0.01" inputMode="decimal" className={inputClass} value={amount} placeholder="0.00"
            onChange={event => { setAmount(event.target.value); setError(''); }} />
          <button type="button" className="text-xs font-medium underline underline-offset-2 hover:text-accent-ink" onClick={() => setAmount(String(outstanding))}>Use full outstanding</button>
        </Field>
        <Field label={into ? 'Received on *' : 'Paid on *'}><input name="date" type="date" defaultValue={today} max={today} min={parchi.issueDate} className={inputClass} /></Field>
        <Field label="Method"><Select name="method" defaultValue="Cash" options={[{ value: 'Cash', label: 'Cash' }, { value: 'Bank Transfer', label: 'Bank transfer' }, { value: 'Cheque', label: 'Cheque' }]} /></Field>
        <Field label="Reference" hint="Cheque or transaction number"><input name="reference" className={inputClass} maxLength={60} /></Field>
      </div>
      <p className="rounded-lg border border-line px-3 py-2.5 text-xs text-fg-2">
        {after === undefined ? <>This posts {into ? 'money received into' : 'money paid from'} cash or bank and updates {party?.name ?? 'the party'}&rsquo;s balance.</>
          : after > 0 ? <>After this, <strong className="font-semibold text-fg">{formatPKR(after)}</strong> stays outstanding and the parchi shows as <strong className="font-semibold text-fg">Partially cleared</strong>.</>
            : <>This settles the full balance. The parchi will show as <strong className="font-semibold text-fg">Cleared</strong>.</>}
      </p>
    </form>
  </Modal>;
}

// ---------------------------------------------------------------------------
// Details: settlement history, reversals, cancellation
// ---------------------------------------------------------------------------

function ParchiDetails({ parchi, onClose, onSettle }: { parchi: Parchi; onClose: () => void; onSettle: () => void }) {
  const { data, role, reverseParchiPayment, cancelParchiSlip } = useErp();
  const today = factoryDate();
  const party = parchiParty(data, parchi);
  const [reversing, setReversing] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const manage = canManage(role);
  const active = parchi.settlements.filter(row => !row.reversal).length;

  function confirm() {
    const result = reversing ? reverseParchiPayment({ parchiId: parchi.id, settlementId: reversing, reason })
      : cancelParchiSlip({ parchiId: parchi.id, reason });
    if ('error' in result) setError(result.error);
    else { setReversing(''); setCancelling(false); setReason(''); setError(''); if (!reversing) onClose(); }
  }

  return <Modal open onClose={onClose} maxWidth="max-w-2xl" title={parchi.number} subtitle={(parchi.direction === 'received' ? 'Received from ' : 'Issued to ') + (party?.name ?? '')}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {manage && !parchi.cancelled && !active && !cancelling && <button type="button" className={cn(secondaryBtnClass, 'mr-auto text-danger')} onClick={() => { setCancelling(true); setReversing(''); }}>Cancel parchi</button>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Close</button>
      {manage && parchiOutstanding(parchi) > 0 && <PrimaryButton type="button" onClick={onSettle}><Banknote className="size-4" aria-hidden="true" /> Record settlement</PrimaryButton>}
    </div>}>
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><ParchiStatusBadge parchi={parchi} today={today} /><DirectionLabel parchi={parchi} />
        {parchi.slipNumber && <span className="text-xs text-fg-3">Slip {parchi.slipNumber}</span>}</div>
      <dl className="grid grid-cols-2 gap-3 rounded-lg bg-surface-2 p-3 text-sm sm:grid-cols-4">
        <div><dt className="text-xs text-fg-3">Amount</dt><dd className="font-semibold tabular-nums">{formatPKR(parchi.amount)}</dd></div>
        <div><dt className="text-xs text-fg-3">Settled</dt><dd className="font-semibold tabular-nums">{formatPKR(parchiSettled(parchi))}</dd></div>
        <div><dt className="text-xs text-fg-3">Outstanding</dt><dd className="font-semibold tabular-nums">{formatPKR(parchiOutstanding(parchi))}</dd></div>
        <div><dt className="text-xs text-fg-3">Due</dt><dd className="font-semibold">{parchi.dueDate}{parchiDaysOverdue(parchi, today) > 0 && <span className="block text-xs font-medium text-danger">{plural(parchiDaysOverdue(parchi, today), 'day')} overdue</span>}</dd></div>
      </dl>
      {parchi.notes && <p className="text-sm text-fg-2">{parchi.notes}</p>}
      {parchi.cancelled && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">Cancelled on {parchi.cancelled.date}: {parchi.cancelled.reason}</p>}
      <section>
        <h3 className="mb-2 text-sm font-semibold">Settlements</h3>
        {parchi.settlements.length ? <div className="overflow-x-auto rounded-lg border border-line">
          <table className="w-full text-left text-[13px]">
            <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3"><tr>
              <th className={th}>Number</th><th className={th}>Date</th><th className={th}>Method</th><th className={th + ' text-right'}>Amount</th><th className={th + ' relative'}><span className="sr-only">Actions</span></th>
            </tr></thead>
            <tbody className="divide-y divide-line">
              {parchi.settlements.map(row => <tr key={row.id} className={cn(row.reversal && 'text-fg-4')}>
                <td className={td + ' whitespace-nowrap font-mono text-xs'}>{row.number}{row.reference && <span className="block font-sans text-fg-3">{row.reference}</span>}</td>
                <td className={td + ' whitespace-nowrap'}>{row.date}</td>
                <td className={td}>{row.method}</td>
                <td className={td + ' whitespace-nowrap text-right tabular-nums' + (row.reversal ? ' line-through' : '')}>{formatPKR(row.amount)}</td>
                <td className={td + ' whitespace-nowrap text-right'}>
                  {row.reversal ? <span className="text-xs">Reversed {row.reversal.date}</span>
                    : manage && <button type="button" className="text-xs font-medium text-danger underline-offset-2 hover:underline" onClick={() => { setReversing(row.id); setCancelling(false); }}>Reverse</button>}
                </td>
              </tr>)}
            </tbody>
          </table>
        </div> : <p className="text-sm text-fg-3">No money has been {parchi.direction === 'received' ? 'received' : 'paid'} against this parchi yet.</p>}
      </section>
      {(reversing || cancelling) && <div className="space-y-2 rounded-lg border border-danger/30 bg-danger-soft/40 p-3">
        <p className="text-sm font-medium">{reversing ? 'Reverse this settlement? The money movement is undone with a new entry and the amount becomes outstanding again.' : 'Cancel this parchi? It stays in the register as Cancelled.'}</p>
        <input className={inputClass} placeholder="Reason, for example: cheque bounced" value={reason} onChange={event => setReason(event.target.value)} aria-label="Reason" />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className={secondaryBtnClass} onClick={() => { setReversing(''); setCancelling(false); setError(''); }}>Keep</button>
          <PrimaryButton type="button" className="bg-danger hover:bg-danger" onClick={confirm}>{reversing ? 'Reverse settlement' : 'Cancel parchi'}</PrimaryButton>
        </div>
      </div>}
    </div>
  </Modal>;
}

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------

const STATUS_FILTERS = [
  { value: 'all', label: 'All statuses' }, { value: 'outstanding', label: 'Still outstanding' }, { value: 'overdue', label: 'Overdue' },
  { value: 'due_soon', label: 'Due in the next 3 days' }, { value: 'open', label: 'Open' }, { value: 'partially_cleared', label: 'Partially cleared' },
  { value: 'cleared', label: 'Cleared' }, { value: 'cancelled', label: 'Cancelled' },
];

export function ParchiRegister() {
  const { data, role, route } = useErp();
  const today = factoryDate();
  const [direction, setDirection] = useState<'all' | Parchi['direction']>('all');
  const [status, setStatus] = useState(route.filter && STATUS_FILTERS.some(row => row.value === route.filter) ? route.filter : 'all');
  const [query, setQuery] = useState('');
  const [creating, setCreating] = useState<Parchi['direction'] | null>(null);
  const [settlingId, setSettlingId] = useState('');
  const [viewingId, setViewingId] = useState(route.selectedId ?? '');
  const all = data.parchis ?? [];
  const reminders = parchiReminders(data, today);
  const report = parchiReport(data, today);
  const term = query.trim().toLowerCase();
  // Parchis with money still outstanding always show; dates narrow the rest by parchi date.
  const [period, setPeriod] = useListPeriod('parchi');
  const dated = all.filter(parchi => parchiOutstanding(parchi) > 0 || inPeriod(parchi.issueDate, period));
  const rows = dated.filter(parchi => {
    if (direction !== 'all' && parchi.direction !== direction) return false;
    const outstanding = parchiOutstanding(parchi);
    if (status === 'outstanding' && outstanding <= 0) return false;
    if (status === 'overdue' && parchiDaysOverdue(parchi, today) <= 0) return false;
    if (status === 'due_soon' && !reminders.dueSoon.includes(parchi)) return false;
    if (['open', 'partially_cleared', 'cleared', 'cancelled'].includes(status) && parchiStatus(parchi) !== status) return false;
    if (!term) return true;
    const party = parchiParty(data, parchi);
    return [parchi.number, parchi.slipNumber, party?.name, party?.code].some(value => value?.toLowerCase().includes(term));
  }).sort((a, b) => b.issueDate.localeCompare(a.issueDate) || b.number.localeCompare(a.number));
  const manage = canManage(role);
  const settling = all.find(row => row.id === settlingId);
  const viewing = all.find(row => row.id === viewingId);

  return <div className="space-y-4">
    <PageHeader title="Parchi register" subtitle="Payment slips given to or received from customers and suppliers, what is still outstanding, and when it is due."
      actions={manage && <>
        <button type="button" className={secondaryBtnClass} onClick={() => setCreating('received')}><ArrowDownLeft className="size-4" aria-hidden="true" /> Receive parchi</button>
        <PrimaryButton type="button" onClick={() => setCreating('issued')}><Plus className="size-4" aria-hidden="true" /> Issue parchi</PrimaryButton>
      </>} />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Stat icon={ArrowDownLeft} label="To receive" value={formatPKR(report.received.outstanding)} detail={plural(report.received.openCount, 'open received parchi')} tone="success" />
      <Stat icon={ArrowUpRight} label="To pay" value={formatPKR(report.issued.outstanding)} detail={plural(report.issued.openCount, 'open issued parchi')} />
      <Stat icon={AlertTriangle} label="Overdue" value={formatPKR(reminders.overdueAmount)} detail={plural(reminders.overdue.length, 'parchi') + ' past the due date'} tone={reminders.overdue.length ? 'danger' : undefined} />
      <Stat icon={CalendarClock} label="Due in 3 days" value={formatPKR(reminders.dueSoonAmount)} detail={plural(reminders.dueSoon.length, 'parchi') + ' coming due'} />
    </div>
    <RegisterToolbar label="Parchi filters">
      <PageTabs label="Direction" active={direction} onChange={id => setDirection(id as typeof direction)} tabs={[
        { id: 'all', label: 'All', count: dated.length },
        { id: 'received', label: 'Received', count: dated.filter(row => row.direction === 'received').length },
        { id: 'issued', label: 'Issued', count: dated.filter(row => row.direction === 'issued').length },
      ]} />
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
        <PeriodButton period={period} onChange={setPeriod} label="Parchi dates" />
        <GlassSelect label={<span className="sr-only">Status</span>} className="w-full sm:w-52" value={status} onValueChange={value => setStatus(value ?? 'all')} options={STATUS_FILTERS} />
        <RegisterSearch label="Search parchis" placeholder="Search number, slip or party" value={query} onChange={setQuery} />
      </div>
    </RegisterToolbar>
    <PeriodNote period={period} hidden={all.length - dated.length} noun="settled parchi" onShowAll={() => setPeriod(null)} className="-mt-2" />
    <Card className="overflow-hidden">
      {rows.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3"><tr>
            <th scope="col" className={th}>Parchi</th>
            <th scope="col" className={th}>Party</th>
            <th scope="col" className={th}>Due</th>
            <th scope="col" className={th + ' text-right'}>Amount</th>
            <th scope="col" className={th + ' text-right'}>Settled</th>
            <th scope="col" className={th + ' text-right'}>Outstanding</th>
            <th scope="col" className={th}>Status</th>
            <th scope="col" className={th + ' relative text-right'}><span className="sr-only">Actions</span></th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {rows.map(parchi => {
              const party = parchiParty(data, parchi);
              const overdue = parchiDaysOverdue(parchi, today);
              const outstanding = parchiOutstanding(parchi);
              return <tr key={parchi.id} className="transition-colors hover:bg-surface-2/60">
                <td className={td + ' whitespace-nowrap'}>
                  <button type="button" className="font-mono text-xs font-semibold text-accent-ink hover:underline" onClick={() => setViewingId(parchi.id)}>{parchi.number}</button>
                  <span className="mt-0.5 flex items-center gap-2"><DirectionLabel parchi={parchi} />{parchi.slipNumber && <span className="text-[11.5px] text-fg-4">Slip {parchi.slipNumber}</span>}</span>
                </td>
                <td className={td + ' min-w-40'}><span className="font-medium">{party?.name ?? 'Unknown party'}</span>
                  <span className="block text-[11.5px] text-fg-4">{party?.code} · {parchi.partyType === 'customer' ? 'Customer' : 'Supplier'}</span></td>
                <td className={td + ' whitespace-nowrap text-xs'}>{parchi.dueDate}
                  {overdue > 0 ? <span className="block font-medium text-danger">{overdue} {overdue === 1 ? 'day' : 'days'} overdue</span>
                    : <span className="block text-fg-4">Dated {parchi.issueDate}</span>}</td>
                <td className={td + ' whitespace-nowrap text-right text-xs tabular-nums'}>{formatPKR(parchi.amount)}</td>
                <td className={td + ' whitespace-nowrap text-right text-xs tabular-nums'}>{formatPKR(parchiSettled(parchi))}</td>
                <td className={td + ' whitespace-nowrap text-right text-xs font-semibold tabular-nums'}>{formatPKR(outstanding)}</td>
                <td className={td}><ParchiStatusBadge parchi={parchi} today={today} /></td>
                <td className={td + ' whitespace-nowrap text-right'}>
                  <div className="inline-flex items-center gap-1">
                    {manage && outstanding > 0 && <button type="button" className={cn(secondaryBtnClass, 'h-7 min-h-7 px-2.5 text-xs')} onClick={() => setSettlingId(parchi.id)}>Settle</button>}
                    <IconAction icon={FileText} label={'View ' + parchi.number} hint="Details" onClick={() => setViewingId(parchi.id)} />
                  </div>
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      </div> : <EmptyState title={all.length ? 'No parchis match these filters' : 'No parchis yet'}
        description={all.length ? 'Change the type, status or search.' : 'Issue a parchi to a supplier or record one received from a customer.'} />}
    </Card>
    {creating && <ParchiFormDialog direction={creating} onClose={() => setCreating(null)} />}
    {settling && <SettleDialog key={settling.id} parchi={settling} onClose={() => setSettlingId('')} />}
    {viewing && !settling && <ParchiDetails parchi={viewing} onClose={() => setViewingId('')} onSettle={() => setSettlingId(viewing.id)} />}
  </div>;
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

export function ParchiReport() {
  const { data, navigate } = useErp();
  const today = factoryDate();
  const report = parchiReport(data, today);
  const sides = [
    { id: 'received', title: 'Received parchis', caption: 'Money owed to the factory', figures: report.received },
    { id: 'issued', title: 'Issued parchis', caption: 'Money the factory owes', figures: report.issued },
  ] as const;
  const open = (id?: string, filter?: string) => navigate('finance', 'parchi', { selectedId: id, filter });

  return <div className="space-y-5">
    <PageHeader title="Parchi report" subtitle={'Outstanding, overdue and settled parchis as of ' + today + '.'}
      actions={<button type="button" className={secondaryBtnClass} onClick={() => open()}>Open parchi register</button>} />

    <div className="grid gap-4 lg:grid-cols-2">
      {sides.map(side => <Card key={side.id} className="p-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold">{side.title}</h2><p className="text-xs text-fg-3">{side.caption}</p>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ['Outstanding', formatPKR(side.figures.outstanding), side.figures.openCount + ' open'],
            ['Overdue', formatPKR(side.figures.overdueAmount), plural(side.figures.overdueCount, 'parchi')],
            ['Due in 7 days', formatPKR(side.figures.dueWeekAmount), plural(side.figures.dueWeekCount, 'parchi')],
            ['Settled this month', formatPKR(side.figures.settledThisMonth), ''],
            ['Cleared', String(side.figures.clearedCount), 'of ' + plural(side.figures.count, 'parchi')],
            ['Cleared by value', side.figures.clearanceRate + '%', ''],
          ].map(([label, value, detail]) => <div key={label} className="rounded-lg bg-surface-2 px-3 py-2.5">
            <dt className="text-xs text-fg-3">{label}</dt>
            <dd className={cn('mt-0.5 font-semibold tabular-nums', label === 'Overdue' && side.figures.overdueAmount > 0 && 'text-danger')}>{value}</dd>
            {detail && <dd className="text-[11.5px] text-fg-4">{detail}</dd>}
          </div>)}
        </dl>
      </Card>)}
    </div>

    <Card className="overflow-hidden">
      <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Aging of outstanding parchis</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3"><tr>
            <th className={th}>Age</th><th className={th + ' text-right'}>To receive</th><th className={th + ' text-right'}>To pay</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {AGING_BUCKETS.map(bucket => <tr key={bucket.id}>
              <td className={td + (bucket.id !== 'not_due' ? ' text-danger' : '')}>{bucket.label}</td>
              <td className={td + ' text-right tabular-nums'}>{formatPKR(report.received.aging[bucket.id])}</td>
              <td className={td + ' text-right tabular-nums'}>{formatPKR(report.issued.aging[bucket.id])}</td>
            </tr>)}
            <tr className="font-semibold"><td className={td}>Total outstanding</td>
              <td className={td + ' text-right tabular-nums'}>{formatPKR(report.received.outstanding)}</td>
              <td className={td + ' text-right tabular-nums'}>{formatPKR(report.issued.outstanding)}</td></tr>
          </tbody>
        </table>
      </div>
    </Card>

    <Card className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
        <h2 className="text-sm font-semibold">Overdue parchis</h2>
        {report.overdue.length > 0 && <button type="button" className="text-xs font-medium text-accent-ink hover:underline" onClick={() => open(undefined, 'overdue')}>Show in register</button>}
      </div>
      {report.overdue.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3"><tr>
            <th className={th}>Parchi</th><th className={th}>Type</th><th className={th}>Party</th><th className={th}>Due</th>
            <th className={th + ' text-right'}>Days overdue</th><th className={th + ' text-right'}>Outstanding</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {report.overdue.map(parchi => <tr key={parchi.id}>
              <td className={td}><button type="button" className="font-mono text-xs font-semibold text-accent-ink hover:underline" onClick={() => open(parchi.id)}>{parchi.number}</button></td>
              <td className={td}><DirectionLabel parchi={parchi} /></td>
              <td className={td + ' min-w-40'}>{parchiParty(data, parchi)?.name}</td>
              <td className={td + ' whitespace-nowrap text-xs'}>{parchi.dueDate}</td>
              <td className={td + ' text-right font-semibold tabular-nums text-danger'}>{parchiDaysOverdue(parchi, today)}</td>
              <td className={td + ' whitespace-nowrap text-right tabular-nums'}>{formatPKR(parchiOutstanding(parchi))}</td>
            </tr>)}
          </tbody>
        </table>
      </div> : <EmptyState title="Nothing overdue" description="Every outstanding parchi is still within its due date." />}
    </Card>

    <Card className="overflow-hidden">
      <h2 className="border-b border-line px-4 py-3 text-sm font-semibold">Outstanding by party</h2>
      {report.received.parties.length + report.issued.parties.length ? <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-line bg-surface-2 text-[11.5px] text-fg-3"><tr>
            <th className={th}>Party</th><th className={th}>Type</th><th className={th + ' text-right'}>Open parchis</th>
            <th className={th + ' text-right'}>Overdue</th><th className={th + ' text-right'}>Outstanding</th>
          </tr></thead>
          <tbody className="divide-y divide-line">
            {(['received', 'issued'] as const).flatMap(direction => report[direction].parties.map(row => {
              const party = parchiParty(data, row);
              return <tr key={direction + row.partyId}>
                <td className={td + ' min-w-44'}><span className="font-medium">{party?.name}</span><span className="block text-[11.5px] text-fg-4">{party?.code}</span></td>
                <td className={td}><DirectionLabel parchi={{ direction }} /></td>
                <td className={td + ' text-right tabular-nums'}>{row.count}</td>
                <td className={td + ' whitespace-nowrap text-right tabular-nums' + (row.overdue > 0 ? ' text-danger' : '')}>{formatPKR(row.overdue)}</td>
                <td className={td + ' whitespace-nowrap text-right font-semibold tabular-nums'}>{formatPKR(row.outstanding)}</td>
              </tr>;
            }))}
          </tbody>
        </table>
      </div> : <EmptyState title="No outstanding parchis" description="Parties appear here while they have money outstanding on a parchi." />}
    </Card>
  </div>;
}
