'use client';

import { ChevronRight, Pencil } from '@/components/ui/icons';
import { useId, useState, type FormEvent } from 'react';
import { Modal, inputClass } from '@/components/ui/Primitives';
import { GlassAccordion, GlassAccordionContent, GlassAccordionItem, GlassAccordionTrigger } from '@/components/liquid-glass/glass-accordion';
import { PrimaryButton, SecondaryButton } from '@/components/ui/Glass';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { canAccessEntryCollection, entryEditor, type EditableCollection } from '@/lib/entry-edits';

const optionLabels: Record<string, string> = {
  true: 'Reconciled', false: 'Pending', in: 'Increase stock', out: 'Reduce stock',
  active: 'Active', inactive: 'Inactive', draft: 'Draft',
};

const auditLabels: Record<string, string> = {
  plannedQty: 'Planned quantity', goodQty: 'Accepted units', rejectQty: 'Rejected units',
  crewName: 'Crew', output: 'Output item', recipe: 'Recipe', materialCost: 'Material cost',
  directLaborCost: 'Direct labor cost', consumption: 'Materials used', scrap: 'Recovered scrap', credit: 'Return credit',
};

type RecordChoice = { id: string; label: string; detail?: string; collection: EditableCollection };
type CustomChoice = { id: string; label: string; detail?: string; onSelect: () => void };

export type EditChoice = RecordChoice | CustomChoice;

const editButtonClass = 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] font-medium text-fg shadow-[0_1px_2px_rgb(20_20_30/5%)] transition-[background-color,border-color,scale] duration-150 hover:border-line-strong hover:bg-surface-2 active:scale-[0.97] [&_svg]:size-3.5 [&_svg]:text-fg-3';

export function EditRegisterButton({ label, choices, className }: { label: string; choices: EditChoice[]; className?: string }) {
  const { role } = useErp();
  const [choosing, setChoosing] = useState(false);
  const [query, setQuery] = useState('');
  const [record, setRecord] = useState<RecordChoice | null>(null);
  const available = choices.filter(choice => !('collection' in choice) || canAccessEntryCollection(choice.collection, role));
  if (!available.length) return null;
  const matches = available.filter(choice => (choice.label + ' ' + (choice.detail ?? '')).toLowerCase().includes(query.trim().toLowerCase()));

  function select(choice: EditChoice) {
    setChoosing(false);
    if ('onSelect' in choice) choice.onSelect();
    else setRecord(choice);
  }

  function open() {
    if (available.length === 1) select(available[0]);
    else { setQuery(''); setChoosing(true); }
  }

  return <div className={className}>
    <button type="button" className={editButtonClass} onClick={open}>
      <Pencil className="size-4 shrink-0" aria-hidden="true" /> {label}
    </button>
    {choosing && <Modal open compact title={label} onClose={() => setChoosing(false)}>
      <div className="space-y-3">
        <input type="search" aria-label="Search entries to edit" placeholder="Search entries" value={query}
          onChange={event => setQuery(event.target.value)} className={inputClass} autoFocus />
        {matches.length ? <ul className="max-h-64 overflow-y-auto rounded-lg border border-[var(--erp-card-border)] divide-y divide-[var(--erp-card-border)]">
          {matches.map(choice => <li key={choice.id}>
            <button type="button" onClick={() => select(choice)}
              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-[var(--erp-workspace)] focus-visible:bg-[var(--erp-workspace)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--accent-focus)]">
              <span className="min-w-0">
                <span className="block font-medium">{choice.label}</span>
                {choice.detail && <span className="block text-xs text-fg-3 dark:text-fg-3">{choice.detail}</span>}
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden="true" />
            </button>
          </li>)}
        </ul> : <p role="status" className="text-sm text-fg-3 dark:text-fg-3">No matching entries.</p>}
      </div>
    </Modal>}
    {record && <EditRecordDialog key={record.id} collection={record.collection} recordId={record.id} reference={record.label} onClose={() => setRecord(null)} />}
  </div>;
}

export function EditRecordDialog({ collection, recordId, reference, onClose, limitation }: {
  collection: EditableCollection; recordId: string; reference: string; onClose: () => void; limitation?: string;
}) {
  const { data, role } = useErp();
  const editor = entryEditor(data, collection, recordId, role);
  if (!editor) return null;
  return <EntryEditor collection={collection} recordId={recordId} reference={reference}
    editor={limitation ? { ...editor, limitation } : editor} onClose={onClose} />;
}

function EntryEditor({ collection, recordId, reference, editor, onClose }: {
  collection: EditableCollection; recordId: string; reference: string; editor: NonNullable<ReturnType<typeof entryEditor>>; onClose: () => void;
}) {
  const { data, saveEntryEdit } = useErp();
  const formId = useId();
  const [values, setValues] = useState(() => Object.fromEntries(Object.entries(editor.values).map(([key, value]) => [key, String(value)])));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const history = (data.entryCorrections ?? []).filter(entry => entry.collection === collection && entry.recordId === recordId);
  const update = (key: string, value: string) => setValues(previous => ({ ...previous, [key]: value }));
  const changed = Object.entries(editor.values).some(([key, value]) => values[key]?.trim() !== String(value));
  const labels = new Map(editor.fields.map(field => [field.key, field.label]));
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = saveEntryEdit({ collection, id: recordId, values, reason });
    if (result) setError(result.error);
    else onClose();
  }
  return <Modal open compact title={'Edit ' + editor.title} subtitle={reference} onClose={onClose} footer={
    <div className="flex justify-end gap-2">
      <SecondaryButton type="button" onClick={onClose}>Cancel</SecondaryButton>
      <PrimaryButton type="submit" form={formId} disabled={!changed || !reason.trim()}>Save changes</PrimaryButton>
    </div>
  }>
    <form id={formId} className="space-y-3" onSubmit={save}>
      {editor.limitation && <p className="text-sm text-fg-3 dark:text-fg-3">{editor.limitation}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        {editor.fields.map(field => {
          const id = formId + '-' + field.key;
          return <div key={id} className={field.type === 'textarea' ? 'space-y-1 sm:col-span-2' : 'space-y-1'}>
            <label htmlFor={id} className="block text-sm font-medium">{field.label}</label>
            {field.options ? <SearchableDropdown id={id} value={values[field.key]} onChange={value => update(field.key, value)}
              options={field.options.map(value => ({ value, label: field.optionLabels?.[value] ?? optionLabels[value] ?? value }))} />
              : field.type === 'textarea' ? <textarea id={id} className={inputClass} rows={2} required={!field.optional} value={values[field.key]} onChange={event => update(field.key, event.target.value)} />
              : <input id={id} type={field.type ?? 'text'} className={inputClass} required={!field.optional} min={field.type === 'number' && !field.signed ? 0 : undefined}
                step={field.type === 'number' ? '0.01' : undefined} value={values[field.key]} onChange={event => update(field.key, event.target.value)} />}
          </div>;
        })}
      </div>
      <label className="block space-y-1 text-sm font-medium">Reason for correction
        <textarea className={inputClass} required rows={2} value={reason} onChange={event => setReason(event.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm text-[var(--erp-danger)]">{error}</p>}
      {history.length > 0 && <GlassAccordion variant="tiles" tint={1} bounce={false} className="w-full text-sm"><GlassAccordionItem value="history">
        <GlassAccordionTrigger>Correction history</GlassAccordionTrigger>
        <GlassAccordionContent>
        <ol className="mt-2 space-y-2">
          {history.map(entry => <li key={entry.id} className="border-t border-[var(--erp-card-border)] pt-2">
            <p>{entry.reason}</p>
            <time className="text-xs text-fg-3 dark:text-fg-3" dateTime={entry.at}>{new Date(entry.at).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</time>
            <ul>{Object.keys(entry.after).filter(key => entry.before[key] !== entry.after[key]).map(key => <li key={key}>
              {labels.get(key) ?? auditLabels[key] ?? key}{' · '}{optionLabels[String(entry.before[key])] ?? (String(entry.before[key]) || '—')}{' → '}{optionLabels[String(entry.after[key])] ?? (String(entry.after[key]) || '—')}
            </li>)}</ul>
          </li>)}
        </ol>
      </GlassAccordionContent></GlassAccordionItem></GlassAccordion>}
    </form>
  </Modal>;
}
