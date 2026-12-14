'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { Card, PageHeader, secondaryBtnClass } from '@/components/ui/Primitives';
import { SearchableDropdown } from '@/components/ui/SearchableDropdown';
import { useErp } from '@/lib/erp-store';
import { supabase } from '@/lib/supabase-browser';
import type { Tables } from '@/lib/database.types';
import { cn } from '@/lib/utils';
import { BusyLabel, ListSkeleton } from '@/components/ui/Loading';

type Change = Tables<'erp_record_history'>;
type Fields = Record<string, unknown>;

const PAGE = 50;

const COLLECTIONS: Record<string, string> = {
  items: 'Item', boms: 'Recipe', suppliers: 'Supplier', dealers: 'Customer', employees: 'Employee',
  accounts: 'Account', accountCategories: 'Account category', purchaseOrders: 'Purchase order',
  goodsReceipts: 'Goods receipt', purchaseInvoices: 'Supplier invoice', purchaseReturns: 'Purchase return',
  stockMovements: 'Stock movement', productionRuns: 'Production batch', workShifts: 'Shift', attendance: 'Attendance',
  leaveRequests: 'Leave request', pieceRates: 'Piece rate', thekaLines: 'Theka line', thekaExceptions: 'Theka exception',
  salesOrders: 'Sales order', salesInvoices: 'Sales invoice', salesReturns: 'Sales return', dispatches: 'Dispatch',
  customerReceipts: 'Customer receipt', customerRefunds: 'Customer refund', salesPriceNotes: 'Price note',
  costAdjustments: 'Cost adjustment', expenses: 'Expense', payments: 'Payment', journalEntries: 'Journal entry',
  parchis: 'Parchi', partyOpenings: 'Opening balance', entryCorrections: 'Entry correction', _settings: 'Setting',
};
const SETTING_LABELS: Record<string, string> = {
  factoryDetails: 'Factory details', accountingClosedThrough: 'Accounts closed through', accountingCloses: 'Accounting closes',
  deletedSalesDraftNumbers: 'Deleted sales drafts',
};
const ACTIONS = { insert: 'Added', update: 'Edited', delete: 'Deleted' } as const;
const NAME_FIELDS = ['number', 'invoiceNumber', 'poNumber', 'grnNumber', 'receiptNumber', 'dispatchNumber', 'voucherNo',
  'entryNo', 'batchNumber', 'code', 'sku', 'name'];

const labelOf = (collection: string) => COLLECTIONS[collection] ?? collection.replace(/([A-Z])/g, ' $1').replace(/^./, c => c.toUpperCase());

function recordName(change: Change) {
  if (change.collection === '_settings') return SETTING_LABELS[change.record_key] ?? change.record_key;
  const data = (change.after ?? change.before) as Fields | null;
  const parts = NAME_FIELDS.map(field => data?.[field]).filter(value => typeof value === 'string' && value) as string[];
  return [...new Set(parts)].slice(0, 2).join(' · ') || change.record_key;
}

function show(value: unknown) {
  if (value === undefined || value === null || value === '') return '—';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 160 ? text.slice(0, 157) + '…' : text;
}

/** The top-level fields that differ, so an edit reads as "rate: 120 → 125". */
function fieldChanges(change: Change) {
  const before = (change.before ?? {}) as Fields;
  const after = (change.after ?? {}) as Fields;
  if (typeof before !== 'object' || typeof after !== 'object' || Array.isArray(before) || Array.isArray(after)) {
    return [{ field: 'value', before: change.before, after: change.after }];
  }
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter(field => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
    .map(field => ({ field, before: before[field], after: after[field] }));
}

export function ChangeHistoryView() {
  const { role, sharedLedger } = useErp();
  const [rows, setRows] = useState<Change[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState('');
  const [collection, setCollection] = useState('all');
  const [action, setAction] = useState('all');
  const [open, setOpen] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const allowed = sharedLedger && role === 'owner_admin';

  const load = useCallback(async (before?: string) => {
    let query = supabase().from('erp_record_history').select('*').order('at', { ascending: false }).order('id', { ascending: false }).limit(PAGE);
    if (collection !== 'all') query = query.eq('collection', collection);
    if (action !== 'all') query = query.eq('action', action);
    if (before) query = query.lt('at', before);
    const { data, error: failure } = await query;
    if (failure) { setError(failure.message); return; }
    setError('');
    setMore(data.length === PAGE);
    setRows(previous => before ? [...(previous ?? []), ...data] : data);
  }, [collection, action]);

  useEffect(() => {
    if (!allowed) return;
    void Promise.resolve().then(() => load());
  }, [allowed, load]);

  const header = <PageHeader title="Change history" subtitle="Every record added, edited or deleted in the ERP, with who did it and when. This history cannot be edited." />;
  if (!allowed) {
    return <div className="space-y-5">{header}<Card className="p-5 text-[13px] text-fg-3">
      {sharedLedger ? 'Only the owner can see the change history.' : 'The change history is kept once the ERP is signed in to the shared database.'}
    </Card></div>;
  }

  return (
    <div className="space-y-5">
      {header}
      <div className="flex flex-wrap gap-2">
        <SearchableDropdown aria-label="Record type" className="w-56" value={collection}
          onChange={value => { setRows(null); setCollection(value); }}
          options={[{ value: 'all', label: 'All record types' }, ...Object.entries(COLLECTIONS).map(([value, label]) => ({ value, label }))
            .sort((a, b) => a.label.localeCompare(b.label))]} />
        <SearchableDropdown aria-label="Change type" className="w-40" value={action}
          onChange={value => { setRows(null); setAction(value); }}
          options={[{ value: 'all', label: 'All changes' }, ...Object.entries(ACTIONS).map(([value, label]) => ({ value, label }))]} />
      </div>
      <Card className="overflow-hidden">
        {error ? <p role="alert" className="p-5 text-[13px] text-danger">Could not load the history: {error}</p>
          : !rows ? <ListSkeleton rows={8} label="Loading history…" />
            : !rows.length ? <p className="p-5 text-[13px] text-fg-3">No changes recorded yet.</p>
              : <ul className="divide-y divide-line">
                {rows.map(change => {
                  const expanded = open === change.id;
                  const fields = expanded ? fieldChanges(change) : [];
                  return (
                    <li key={change.id}>
                      <button type="button" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : change.id)}
                        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-surface-2">
                        <span className={cn('w-16 rounded-md px-1.5 py-0.5 text-center text-xs font-medium',
                          change.action === 'insert' ? 'bg-success-soft text-success' : change.action === 'delete' ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent-ink')}>
                          {ACTIONS[change.action as keyof typeof ACTIONS] ?? change.action}
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[13px] font-medium">{labelOf(change.collection)} · {recordName(change)}</span>
                          <span className="block truncate text-xs text-fg-3">{change.user_email ?? 'Unknown user'} · {new Date(change.at).toLocaleString('en-PK', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                        </span>
                        <ChevronDown className={cn('size-4 text-fg-4 transition-transform', expanded && 'rotate-180')} aria-hidden="true" />
                      </button>
                      {expanded && (
                        <div className="overflow-x-auto bg-surface-2 px-5 pb-4 pt-1">
                          {fields.length ? <table className="w-full text-left text-xs">
                            <thead className="text-fg-3"><tr><th className="py-1.5 pr-4 font-medium">Field</th><th className="py-1.5 pr-4 font-medium">Before</th><th className="py-1.5 font-medium">After</th></tr></thead>
                            <tbody className="divide-y divide-line">
                              {fields.map(row => (
                                <tr key={row.field} className="align-top">
                                  <td className="py-1.5 pr-4 font-medium">{row.field}</td>
                                  <td className="max-w-80 break-words py-1.5 pr-4 font-mono text-fg-3">{show(row.before)}</td>
                                  <td className="max-w-80 break-words py-1.5 font-mono">{show(row.after)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table> : <p className="py-2 text-xs text-fg-3">No field values changed.</p>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>}
      </Card>
      {more && rows && <button type="button" className={secondaryBtnClass} disabled={loadingMore}
        onClick={() => { setLoadingMore(true); load(rows[rows.length - 1].at).finally(() => setLoadingMore(false)); }}>
        <BusyLabel busy={loadingMore} idle="Show older changes" working="Loading…" /></button>}
    </div>
  );
}
