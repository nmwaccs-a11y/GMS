'use client';

import { useState, type FormEvent } from 'react';
import { Card, Modal, PageHeader, inputClass, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { Select } from '@/components/ui/Select';
import { useErp } from '@/lib/erp-store';
import { canAddEmployee } from '@/lib/employee-records';
import type { Department, WorkStage } from '@/lib/erp-types';
import { WORK_STAGES, WORK_STAGE_LABELS, departmentList, operationList } from '@/lib/work-lists';

type ListKey = 'departments' | 'workOperations';
type Entry = Department;

const LISTS: Record<ListKey, { title: string; noun: string; hint: string; stageHint: string }> = {
  departments: {
    title: 'Departments', noun: 'department',
    hint: 'Where employees work. A crew can post production for a stage when one of its members is in a department of that stage.',
    stageHint: 'Crews from this department can post batches of this stage.',
  },
  workOperations: {
    title: 'Piece-rate operations', noun: 'operation',
    hint: 'Work paid per accepted unit. A batch pays the crew every active operation of its stage, at each operation’s rate for the model.',
    stageHint: 'Batches of this stage pay this operation’s piece rate.',
  },
};

function EntryDialog({ list, entry, onClose }: { list: ListKey; entry?: Entry; onClose: () => void }) {
  const { saveWorkListEntry } = useErp();
  const config = LISTS[list];
  const [stage, setStage] = useState<WorkStage>(entry?.stage ?? 'none');
  const [status, setStatus] = useState<Entry['status']>(entry?.status ?? 'active');
  const [error, setError] = useState('');

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name') ?? '');
    const result = saveWorkListEntry(list, { name, stage, status }, entry?.id);
    if (result) setError(result.error);
    else onClose();
  }

  return <Modal open onClose={onClose} title={(entry ? 'Edit ' : 'Add ') + config.noun} maxWidth="max-w-lg"
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="mr-auto text-sm text-[var(--erp-danger)]">{error}</p>}
      <button type="button" onClick={onClose} className={secondaryBtnClass}>Cancel</button>
      <PrimaryButton type="submit" form="work-list-entry">Save {config.noun}</PrimaryButton>
    </div>}>
    <form id="work-list-entry" onSubmit={submit} noValidate className="space-y-3.5">
      <label className="block space-y-1 text-sm font-medium"><span className="block">Name *</span>
        <input className={inputClass} name="name" maxLength={50} defaultValue={entry?.name}
          placeholder={list === 'departments' ? 'For example, Washing machine assembly' : 'For example, Drum fitting'} />
        {entry && <span className="block text-xs font-normal text-fg-3">The name cannot change once employees, rates or theka lines use it.</span>}
      </label>
      <label className="block space-y-1 text-sm font-medium"><span className="block">Production stage</span>
        <Select value={stage} aria-label="Production stage" onChange={next => setStage(next as WorkStage)}
          options={WORK_STAGES.map(value => ({ value, label: WORK_STAGE_LABELS[value] }))} />
        <span className="block text-xs font-normal text-fg-3">{config.stageHint}</span>
      </label>
      <label className="block space-y-1 text-sm font-medium"><span className="block">Status</span>
        <Select value={status} aria-label="Status" onChange={next => setStatus(next as Entry['status'])}
          options={[{ value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive (hidden from new entries)' }]} />
      </label>
    </form>
  </Modal>;
}

function ListCard({ list, entries, usage, canManage, onEdit }: {
  list: ListKey; entries: Entry[]; usage: (name: string) => string; canManage: boolean; onEdit: (entry?: Entry) => void;
}) {
  const config = LISTS[list];
  return <Card className="overflow-hidden">
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-4">
      <div className="min-w-0 max-w-xl">
        <h2 className="text-[15px] font-semibold">{config.title}</h2>
        <p className="mt-0.5 text-xs leading-5 text-fg-3">{config.hint}</p>
      </div>
      {canManage && <button type="button" className={secondaryBtnClass} onClick={() => onEdit()}>Add {config.noun}</button>}
    </div>
    <ul className="divide-y divide-line">
      {entries.map(entry => <li key={entry.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
        <div className="min-w-0">
          <p className="truncate font-medium">{entry.name}{entry.status === 'inactive' && <span className="ml-2 text-xs font-normal text-fg-3">Inactive</span>}</p>
          <p className="text-xs text-fg-3">{WORK_STAGE_LABELS[entry.stage]} · {usage(entry.name)}</p>
        </div>
        {canManage && <button type="button" className={secondaryBtnClass} aria-label={'Edit ' + entry.name} onClick={() => onEdit(entry)}>Edit</button>}
      </li>)}
    </ul>
  </Card>;
}

export function WorkListsView() {
  const { data, role } = useErp();
  const canManage = canAddEmployee(role);
  const [editing, setEditing] = useState<{ list: ListKey; entry?: Entry } | null>(null);
  const plural = (count: number, noun: string) => count + ' ' + noun + (count === 1 ? '' : 's');

  return <div className="space-y-4">
    <PageHeader title="Departments & operations"
      subtitle="Set these up for every product line, such as fans, washing machines or heaters. The stage decides which crews and rates a production batch uses." />
    <div className="grid gap-4 lg:grid-cols-2">
      <ListCard list="departments" entries={departmentList(data)} canManage={canManage} onEdit={entry => setEditing({ list: 'departments', entry })}
        usage={name => plural(data.employees.filter(employee => employee.department === name).length, 'employee')} />
      <ListCard list="workOperations" entries={operationList(data)} canManage={canManage} onEdit={entry => setEditing({ list: 'workOperations', entry })}
        usage={name => plural(data.pieceRates.filter(rule => rule.operation === name).length, 'rate')} />
    </div>
    {editing && <EntryDialog list={editing.list} entry={editing.entry} onClose={() => setEditing(null)} />}
  </div>;
}
