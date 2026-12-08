'use client';

import { useState } from 'react';
import { useErp } from '@/lib/erp-store';
import { entryEditor, type EntryEdit } from '@/lib/entry-edits';
import { procurementInputClass as inputClass } from './ProcurementControls';

export function useEntryUpdate() {
  const { data, role, saveEntryEdit } = useErp();
  const [reason, setReason] = useState('');
  function editor(collection: EntryEdit['collection'], id: string) {
    return entryEditor(data, collection, id, role);
  }
  function update(entries: Omit<EntryEdit, 'reason'>[]) {
    const edits = entries.map(entry => {
      const current = editor(entry.collection, entry.id);
      if (!current) return null;
      return { ...entry, reason, values: Object.fromEntries(Object.entries(current.values)
        .map(([key, value]) => [key, entry.values[key] ?? String(value)])) };
    });
    if (edits.some(entry => !entry)) return { error: 'This entry is no longer available to update.' };
    return saveEntryEdit(edits.filter(entry => entry !== null));
  }
  return { editor, update, reason, setReason };
}

export function EntryUpdateReason({ value, onChange, limitation }: {
  value: string; onChange: (value: string) => void; limitation?: string;
}) {
  return <div className="space-y-2 border-t border-[var(--erp-card-border)] pt-2.5">
    {limitation && <p className="text-xs text-[var(--erp-chart-caption)]">{limitation}</p>}
    <label className="block space-y-1 text-sm font-medium">Reason for correction
      <textarea required rows={2} className={inputClass} value={value} onChange={event => onChange(event.target.value)} />
    </label>
  </div>;
}
