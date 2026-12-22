import type { ComponentProps, ReactNode } from 'react';
import { Card, StatusLabel } from './Primitives';

export const orderGridClass = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,20.5rem),1fr))] items-stretch gap-3';

export function OrderCard({ reference, party, status, dates, lines, progress, total, actions }: {
  reference: string;
  party?: string;
  status: ComponentProps<typeof StatusLabel>;
  dates: ReactNode;
  lines: { id: string; name: string; quantity: string }[];
  progress: { label: string; accessibleLabel: string; value: number; max: number; percent: number; detail: string };
  total: string;
  actions: ReactNode;
}) {
  // Every card has the same shape whatever its data: three product rows (more are summed up), one dates
  // row and a footer sized for a button, so cards line up in the grid.
  const shown = lines.slice(0, lines.length > MAX_LINES ? MAX_LINES - 1 : MAX_LINES);
  const hidden = lines.length - shown.length;
  return <Card className="flex h-full w-full max-w-[25rem] flex-col gap-3 rounded-xl p-4">
    <div className="flex min-h-6 items-start justify-between gap-x-3">
      <h2 className="truncate font-semibold">{reference}</h2>
      <span className="shrink-0"><StatusLabel {...status} /></span>
    </div>
    <div>
      <p className="truncate text-sm font-medium">{party}</p>
      <p className="mt-1 flex h-4 gap-x-2 overflow-hidden text-xs text-fg-3 dark:text-fg-3">{dates}</p>
    </div>
    <ul className="h-[5.375rem] space-y-1 border-y border-line py-2 text-sm dark:border-line" title={hidden ? lines.map(line => line.name + ': ' + line.quantity).join('\n') : undefined}>
      {shown.map(line => <li key={line.id} className="flex justify-between gap-3">
        <span className="min-w-0 truncate" title={line.name}>{line.name}</span>
        <span className="shrink-0 tabular-nums">{line.quantity}</span>
      </li>)}
      {hidden > 0 && <li className="text-xs leading-5 text-fg-3">+ {hidden} more product{hidden === 1 ? '' : 's'}</li>}
    </ul>
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{progress.label}</span><strong className="tabular-nums">{progress.percent}%</strong>
      </div>
      <progress aria-label={progress.accessibleLabel} value={progress.value} max={progress.max}
        className="block h-2 w-full appearance-none overflow-hidden rounded-full border-0 bg-surface-3 dark:bg-surface-3 [&::-webkit-progress-bar]:bg-surface-3 [&::-webkit-progress-value]:bg-green-700 [&::-moz-progress-bar]:bg-green-700 dark:[&::-webkit-progress-bar]:bg-surface-3 dark:[&::-webkit-progress-value]:bg-green-500 dark:[&::-moz-progress-bar]:bg-green-500" />
      <p className="truncate text-xs text-fg-3 dark:text-fg-3">{progress.detail}</p>
    </div>
    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line pt-3 dark:border-line">
      <strong className="shrink-0 whitespace-nowrap text-sm tabular-nums">{total}</strong>
      <div className="flex min-h-9 min-w-0 items-center justify-end gap-1.5">{actions}</div>
    </div>
  </Card>;
}

const MAX_LINES = 3;
