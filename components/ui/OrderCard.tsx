import type { ComponentProps, ReactNode } from 'react';
import { Card, StatusLabel } from './Primitives';

export const orderGridClass = 'grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] items-start gap-3';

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
  return <Card className="w-full max-w-[25rem] space-y-3 rounded-xl p-4">
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
      <h2 className="font-semibold">{reference}</h2>
      <StatusLabel {...status} />
    </div>
    <div>
      <p className="text-sm font-medium">{party}</p>
      <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-[#62626B] dark:text-[#A1A1AA]">{dates}</p>
    </div>
    <ul className="space-y-1 border-y border-[#EBEBF0] py-2 text-sm dark:border-[#262833]">
      {lines.map(line => <li key={line.id} className="flex justify-between gap-3">
        <span className="min-w-0 wrap-break-word">{line.name}</span>
        <span className="shrink-0 tabular-nums">{line.quantity}</span>
      </li>)}
    </ul>
    <div className="space-y-1">
      <div className="flex justify-between gap-2 text-sm">
        <span>{progress.label}</span><strong className="tabular-nums">{progress.percent}%</strong>
      </div>
      <progress aria-label={progress.accessibleLabel} value={progress.value} max={progress.max}
        className="block h-2 w-full appearance-none overflow-hidden rounded-full border-0 bg-[#EBEBF0] dark:bg-[#272935] [&::-webkit-progress-bar]:bg-[#EBEBF0] [&::-webkit-progress-value]:bg-green-700 [&::-moz-progress-bar]:bg-green-700 dark:[&::-webkit-progress-bar]:bg-[#272935] dark:[&::-webkit-progress-value]:bg-green-500 dark:[&::-moz-progress-bar]:bg-green-500" />
      <p className="text-xs text-[#62626B] dark:text-[#A1A1AA]">{progress.detail}</p>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EBEBF0] pt-3 dark:border-[#262833]">
      <strong className="text-sm tabular-nums">{total}</strong>
      <div className="flex flex-wrap gap-1.5">{actions}</div>
    </div>
  </Card>;
}
