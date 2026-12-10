import { Package, Pencil, Trash2 } from '@/components/ui/icons';
import { purchaseMoney } from '@/lib/print-purchase';

export type ReturnNoteLine = {
  key: string;
  name: string;
  reference: string;
  quantityLabel: string;
  reason: string;
  amount: number;
};

export function ReturnNoteLines({ kind, lines, onRemove, onSelect, selectedKey }: {
  kind: 'credit' | 'debit';
  lines: ReturnNoteLine[];
  onRemove?: (key: string) => void;
  onSelect?: (key: string) => void;
  selectedKey?: string;
}) {
  const label = kind === 'credit' ? 'Credit' : 'Debit';
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  return <section className="flex min-w-0 flex-col rounded-xl border border-[var(--erp-card-border)] bg-[var(--erp-workspace)]">
    <div className="flex items-center justify-between gap-3 border-b border-[var(--erp-card-border)] px-4 py-3">
      <h3 className="text-sm font-semibold">{label} note lines</h3>
      <span className="text-xs text-[var(--erp-chart-caption)]">{lines.length} {lines.length === 1 ? 'item' : 'items'}</span>
    </div>
    {lines.length ? <ul className="flex-1 divide-y divide-[var(--erp-card-border)]">
      {lines.map(line => <li key={line.key} className={'grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 px-4 py-3' + (selectedKey === line.key ? ' bg-white dark:bg-surface' : '')}>
        <div className="min-w-0">
          <p className="wrap-break-word text-sm font-semibold">{line.name}</p>
          <p className="mt-0.5 text-xs text-[var(--erp-chart-caption)]">{line.reference} · {line.quantityLabel}</p>
          <p className="mt-1 whitespace-pre-wrap wrap-break-word text-sm">{line.reason}</p>
        </div>
        <div className="flex items-center gap-1.5">
          <strong className="text-sm tabular-nums">{purchaseMoney(line.amount)}</strong>
          {onSelect && <button type="button" aria-label={'Edit ' + line.name + ' return line'} aria-pressed={selectedKey === line.key}
            className="grid size-8 place-items-center rounded-md text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-950"
            onClick={() => onSelect(line.key)}><Pencil className="size-4" aria-hidden="true" /></button>}
          {onRemove && <button type="button" aria-label={'Remove ' + line.name + ' from return'} title="Remove item"
            onClick={() => onRemove(line.key)} className="grid size-8 place-items-center rounded-md text-[var(--erp-danger)] hover:bg-[var(--erp-danger-soft)]">
            <Trash2 className="size-4" aria-hidden="true" />
          </button>}
        </div>
      </li>)}
    </ul> : <div className="flex min-h-36 flex-1 flex-col items-center justify-center gap-2 p-4 text-center text-sm text-[var(--erp-chart-caption)]">
      <Package className="size-5" aria-hidden="true" /> Add items to review the {kind} note.
    </div>}
    <dl className="space-y-2 rounded-b-xl border-t border-[var(--erp-card-border)] bg-white px-4 py-3 text-sm dark:bg-surface" aria-live="polite">
      <div className="flex justify-between gap-3 text-[var(--erp-chart-caption)]"><dt>{label} subtotal</dt><dd className="tabular-nums">{purchaseMoney(total)}</dd></div>
      <div className="flex justify-between gap-3 border-t border-[var(--erp-card-border)] pt-2 font-semibold"><dt>Total {kind}</dt><dd className="tabular-nums">{purchaseMoney(total)}</dd></div>
    </dl>
  </section>;
}
