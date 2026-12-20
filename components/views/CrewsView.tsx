'use client';

import { useId, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Factory, Pencil, Plus, Search, Trash2, Users, X } from '@/components/ui/icons';
import { Card, EmptyState, Modal, PageHeader, inputClass, primaryBtnClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { IconAction } from '@/components/ui/IconAction';
import { useErp } from '@/lib/erp-store';
import { canAddEmployee } from '@/lib/employee-records';
import { crewCandidates, crewShares, crewSummaries, type CrewSummary } from '@/lib/crews';
import { formatPKR } from '@/lib/erp-engine';
import { departmentList, stageOf } from '@/lib/work-lists';
import { cn } from '@/lib/utils';
import { PayrollConfigDialog, PayrollFormSection, PayrollPreview, PayrollPreviewRow } from './PayrollConfigDialog';

const STAGE_LABEL = { winding: 'Sub-assembly', assembly: 'Final assembly' } as const;

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]?.toUpperCase()).join('');

function Avatar({ name, className }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={cn('grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-[11px] font-semibold text-accent-ink', className)}>{initials(name)}</span>;
}

export function CrewsView() {
  const { data, role, navigate } = useErp();
  const canManage = canAddEmployee(role);
  const crews = useMemo(() => crewSummaries(data), [data]);
  const loose = crewCandidates(data).filter(employee => !employee.crewId);
  const [editing, setEditing] = useState<CrewSummary | 'new' | null>(null);
  const [removing, setRemoving] = useState<CrewSummary | null>(null);
  const people = crews.reduce((sum, crew) => sum + crew.members.length, 0);

  return <div className="space-y-5">
    <PageHeader title="Crews" subtitle="Groups of piecework workers. Production batches are recorded against a crew, and its Thursday pay is split among its people."
      actions={canManage && <button type="button" className={primaryBtnClass} onClick={() => setEditing('new')}>
        <Plus className="size-4" aria-hidden="true" /> New crew
      </button>} />

    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {[
        { label: 'Crews', value: crews.length, note: 'With at least one person' },
        { label: 'People in crews', value: people, note: 'Piecework workers' },
        { label: 'Not in a crew', value: loose.length, note: loose.length ? 'Piecework workers who cannot post batches yet' : 'Every piecework worker has a crew', warn: loose.length > 0 },
        { label: 'Thursday pay due', value: formatPKR(crews.reduce((sum, crew) => sum + crew.unpaidPay, 0)), note: 'Worked out, not yet paid' },
      ].map(stat => <Card key={stat.label} className="p-4">
        <p className="text-sm font-medium">{stat.label}</p>
        <p className={cn('mt-2 text-xl font-semibold tabular-nums', stat.warn && 'text-warning')}>{stat.value}</p>
        <p className="mt-1 text-xs text-fg-3">{stat.note}</p>
      </Card>)}
    </div>

    {loose.length > 0 && <Card className="flex flex-wrap items-center gap-x-4 gap-y-2 border-warning/30 bg-warning-soft/40 px-4 py-3 text-sm">
      <AlertTriangle className="size-4 shrink-0 text-warning" aria-hidden="true" />
      <span className="min-w-0 flex-1"><strong className="font-semibold">{loose.length === 1 ? '1 piecework worker is' : loose.length + ' piecework workers are'} not in a crew:</strong>{' '}
        {loose.map(employee => employee.name).join(', ')}. Add them to a crew so their batches and pay are counted.</span>
      {canManage && <button type="button" className={secondaryBtnClass} onClick={() => setEditing('new')}>Make a crew</button>}
    </Card>}

    {crews.length ? <div className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
      {crews.map(crew => <Card key={crew.id} className="flex flex-col">
        <div className="flex items-start gap-3 border-b border-line px-4 py-3.5">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-fg-2"><Users className="size-[18px]" aria-hidden="true" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[14px] font-semibold">{crew.name}</h2>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {crew.stages.length ? crew.stages.map(stage => <span key={stage} className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[11px] font-medium text-accent-ink">{STAGE_LABEL[stage]}</span>)
                : <span className="rounded-md bg-warning-soft px-1.5 py-0.5 text-[11px] font-medium text-warning">No production stage</span>}
              <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-medium text-fg-3">{crew.members.length} {crew.members.length === 1 ? 'person' : 'people'}</span>
            </div>
          </div>
          {canManage && <div className="flex shrink-0 items-center">
            <IconAction icon={Pencil} label={'Edit ' + crew.name} hint="Edit crew" className="text-fg-3 hover:bg-surface-3 hover:text-fg"
              iconClassName="motion-safe:transition-transform motion-safe:group-hover:-rotate-12" onClick={() => setEditing(crew)} />
            <IconAction icon={Trash2} label={'Remove ' + crew.name} hint="Remove crew" className="text-fg-3 hover:bg-danger-soft hover:text-danger"
              onClick={() => setRemoving(crew)} />
          </div>}
        </div>
        <ul className="flex-1 divide-y divide-line px-4">
          {crew.members.map(({ employee, sharePct, setShare }) => <li key={employee.id} className="flex items-center gap-3 py-2.5">
            <Avatar name={employee.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{employee.name}</p>
              <p className="truncate text-[11.5px] text-fg-3">{employee.designation} · {employee.department}{employee.status === 'on_leave' ? ' · On leave' : ''}</p>
            </div>
            <div className="w-24 shrink-0 text-right">
              <p className="text-[13px] font-semibold tabular-nums">{sharePct}%</p>
              <div className="mt-1 h-1 overflow-hidden rounded-full bg-surface-3" title={setShare ? 'Set share' : 'Equal share of the rest'}>
                <div className={cn('h-full rounded-full', setShare ? 'bg-accent' : 'bg-accent/50')} style={{ width: sharePct + '%' }} />
              </div>
            </div>
          </li>)}
        </ul>
        <div className="grid grid-cols-3 divide-x divide-line border-t border-line text-center">
          {[
            ['Batches posted', String(crew.batches)],
            ['Last batch', crew.lastBatchDate ?? '—'],
            ['Pay due', crew.unpaidPay ? formatPKR(crew.unpaidPay) : '—'],
          ].map(([label, value]) => <div key={label} className="px-2 py-2.5">
            <p className="text-[11px] text-fg-3">{label}</p>
            <p className="mt-0.5 truncate text-[12.5px] font-semibold tabular-nums">{value}</p>
          </div>)}
        </div>
        {crew.openBatches > 0 && <button type="button" onClick={() => navigate('production', 'production_runs', { filter: 'pending_approval' })}
          className="border-t border-line px-4 py-2 text-left text-xs text-fg-3 hover:text-fg">
          {crew.openBatches} {crew.openBatches === 1 ? 'batch' : 'batches'} waiting for approval →
        </button>}
      </Card>)}
    </div> : <Card><EmptyState title="No crews yet" description="Make a crew from your piecework workers so production batches can be recorded against it."
      actionLabel={canManage ? 'New crew' : undefined} onAction={canManage ? () => setEditing('new') : undefined} /></Card>}

    {editing && <CrewDialog crew={editing === 'new' ? undefined : editing} onClose={() => setEditing(null)} />}
    {removing && <RemoveCrewDialog crew={removing} onClose={() => setRemoving(null)} />}
    <p className="text-xs text-fg-3"><Factory className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
      A crew can record batches for a stage when one of its people works in a department of that stage.
      Departments and their stages are set in Master data → Departments & operations.</p>
  </div>;
}

type Row = { employeeId: string; share: string };

function CrewDialog({ crew, onClose }: { crew?: CrewSummary; onClose: () => void }) {
  const { data, saveCrew } = useErp();
  const formId = useId();
  const [name, setName] = useState(crew?.name ?? '');
  const [rows, setRows] = useState<Row[]>(() => crew?.members.map(({ employee }) => ({ employeeId: employee.id, share: employee.crewSplitPct === undefined ? '' : String(employee.crewSplitPct) })) ?? []);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const candidates = crewCandidates(data);
  const byId = new Map(data.employees.map(employee => [employee.id, employee]));
  const chosen = new Set(rows.map(row => row.employeeId));
  const term = query.trim().toLowerCase();
  const available = candidates.filter(employee => !chosen.has(employee.id) &&
    (!term || [employee.name, employee.code, employee.department, employee.crewName].some(value => value?.toLowerCase().includes(term))));
  const shares = crewShares(rows.map(row => ({ crewSplitPct: row.share === '' ? undefined : Number(row.share) })));
  const setTotal = rows.reduce((sum, row) => sum + (row.share === '' ? 0 : Number(row.share) || 0), 0);
  const departments = departmentList(data);
  const stages = [...new Set(rows.map(row => stageOf(departments, byId.get(row.employeeId)?.department)))].filter(stage => stage !== 'none');
  const moving = rows.map(row => byId.get(row.employeeId)).filter(employee => employee?.crewId && employee.crewId !== crew?.id);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = saveCrew({ crewId: crew?.id, name, members: rows.map(row => ({ employeeId: row.employeeId, sharePct: row.share === '' ? undefined : Number(row.share) })) });
    if ('error' in result) setError(result.error); else onClose();
  }

  return <PayrollConfigDialog formId={formId} title={crew ? 'Edit crew' : 'New crew'} subtitle={crew?.name}
    saveLabel={crew ? 'Save crew' : 'Create crew'} error={error} onClose={onClose} onSubmit={save}
    preview={<PayrollPreview title="Crew preview">
      <p className="text-lg font-semibold">{name.trim() || 'Unnamed crew'}</p>
      <dl className="mt-2 divide-y divide-[var(--erp-card-border)]">
        <PayrollPreviewRow label="People">{rows.length}</PayrollPreviewRow>
        <PayrollPreviewRow label="Can record">{stages.length ? stages.map(stage => STAGE_LABEL[stage as keyof typeof STAGE_LABEL]).join(', ') : 'No stage yet'}</PayrollPreviewRow>
        <PayrollPreviewRow label="Set shares">{rows.some(row => row.share !== '') ? Math.round(setTotal * 100) / 100 + '%' : 'All equal'}</PayrollPreviewRow>
      </dl>
      {rows.length > 0 && <div className="mt-3 space-y-2">
        {rows.map((row, i) => <div key={row.employeeId}>
          <div className="flex justify-between text-xs"><span className="truncate">{byId.get(row.employeeId)?.name}</span><span className="tabular-nums">{shares[i]}%</span></div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-3"><div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: shares[i] + '%' }} /></div>
        </div>)}
      </div>}
      {moving.length > 0 && <p className="mt-3 text-xs text-[var(--erp-chart-caption)]">
        {moving.map(employee => employee!.name + ' moves from ' + employee!.crewName).join('; ')}.</p>}
      <p className="mt-3 text-xs text-[var(--erp-chart-caption)]">Leave a share empty to split what is left of 100% equally. Thursday pay not yet paid is split by these shares.</p>
    </PayrollPreview>}>
    <PayrollFormSection title="Crew name" icon={Users}>
      <label className="block space-y-1 text-sm font-medium">Name
        <input value={name} onChange={event => setName(event.target.value)} maxLength={80} required className={inputClass} placeholder="e.g. Rasheed winding crew" autoFocus={!crew} />
      </label>
    </PayrollFormSection>
    <PayrollFormSection title={`People (${rows.length})`} icon={Users}>
      {rows.length ? <ul className="divide-y divide-line rounded-lg border border-line">
        {rows.map((row, i) => {
          const employee = byId.get(row.employeeId);
          return <li key={row.employeeId} className="flex items-center gap-2.5 px-3 py-2">
            <Avatar name={employee?.name ?? '?'} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium">{employee?.name}</p>
              <p className="truncate text-[11.5px] text-fg-3">{employee?.department}</p>
            </div>
            <label className="flex shrink-0 items-center gap-1 text-xs text-fg-3">
              <span className="sr-only">Share for {employee?.name}</span>
              <input type="number" min="0" max="100" step="0.01" inputMode="decimal" value={row.share} placeholder={String(shares[i])}
                onChange={event => setRows(list => list.map((entry, k) => k === i ? { ...entry, share: event.target.value } : entry))}
                className={cn(inputClass, 'h-8 w-20 text-right tabular-nums')} />%
            </label>
            <button type="button" aria-label={'Take ' + employee?.name + ' out of the crew'} title="Take out of the crew"
              onClick={() => setRows(list => list.filter((_, k) => k !== i))}
              className="grid size-7 shrink-0 place-items-center rounded-md text-fg-3 hover:bg-danger-soft hover:text-danger"><X className="size-3.5" aria-hidden="true" /></button>
          </li>;
        })}
      </ul> : <p className="rounded-lg border border-dashed border-line px-3 py-4 text-center text-sm text-fg-3">Add people from the list below.</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-fg-3">Add piecework workers</span>
        {rows.some(row => row.share !== '') && <button type="button" className="text-xs font-medium text-fg-3 underline underline-offset-2 hover:text-fg"
          onClick={() => setRows(list => list.map(row => ({ ...row, share: '' })))}>Split equally</button>}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-3" aria-hidden="true" />
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} aria-label="Find a worker" placeholder="Find by name, code or department" className={cn(inputClass, 'pl-9')} />
      </div>
      <ul className="max-h-48 space-y-1 overflow-y-auto">
        {available.map(employee => <li key={employee.id}>
          <button type="button" onClick={() => { setRows(list => [...list, { employeeId: employee.id, share: '' }]); setError(''); }}
            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-surface-2">
            <Avatar name={employee.name} className="size-6 text-[10px]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]">{employee.name}</span>
              <span className="block truncate text-[11.5px] text-fg-3">{employee.department}{employee.crewName ? ' · now in ' + employee.crewName : ' · not in a crew'}</span>
            </span>
            <Plus className="size-4 shrink-0 text-fg-3" aria-hidden="true" />
          </button>
        </li>)}
        {!available.length && <li className="px-2 py-2 text-sm text-fg-3">{candidates.length ? 'No more piecework workers match.' : 'No piecework workers yet. Add employees paid by Theka (Piece Rate) first.'}</li>}
      </ul>
    </PayrollFormSection>
  </PayrollConfigDialog>;
}

function RemoveCrewDialog({ crew, onClose }: { crew: CrewSummary; onClose: () => void }) {
  const { removeCrew } = useErp();
  const [error, setError] = useState('');
  return <Modal open compact title="Remove crew" subtitle={crew.name} onClose={onClose}
    footer={<div className="flex justify-end gap-2">
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
      <button type="button" className={cn(primaryBtnClass, 'bg-danger hover:bg-danger/90')} onClick={() => {
        const result = removeCrew(crew.id);
        if (result) setError(result.error); else onClose();
      }}>Remove crew</button>
    </div>}>
    <p className="text-sm">{crew.members.map(member => member.employee.name).join(', ')} will no longer be in a crew. Their employee records stay as they are.</p>
    <p className="mt-2 text-sm text-fg-3">Batches already posted keep this crew’s name in their history.</p>
    {error && <p role="alert" className="mt-3 text-sm text-[var(--erp-danger)]">{error}</p>}
  </Modal>;
}
