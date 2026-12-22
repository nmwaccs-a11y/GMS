import type { ReactNode } from 'react';
import { Loader } from './icons';
import { cn } from '@/lib/utils';

/** A small turning circle for buttons and inline waits. */
export function Spinner({ className, label }: { className?: string; label?: string }) {
  return (
    <>
      <Loader className={cn('size-4 shrink-0 animate-spin motion-reduce:animate-[spin_1.5s_linear_infinite]', className)} aria-hidden="true" />
      {label && <span className="sr-only">{label}</span>}
    </>
  );
}

/** A button label that swaps in a spinner while the action runs, without changing the button's width much. */
export function BusyLabel({ busy, idle, working }: { busy: boolean; idle: ReactNode; working: string }) {
  return busy ? <><Spinner /> {working}</> : <>{idle}</>;
}

export function Bone({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('erp-skeleton rounded-md', className)} />;
}

/** Rows of a table or list while it loads. */
export function ListSkeleton({ rows = 5, label = 'Loading…' }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="divide-y divide-line">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-4 px-5 py-3.5">
          <Bone className="h-5 w-16 rounded-md" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Bone className={cn('h-3.5', index % 2 ? 'w-2/5' : 'w-1/2')} />
            <Bone className="h-3 w-1/4" />
          </div>
          <Bone className="size-6 rounded-md" />
        </div>
      ))}
    </div>
  );
}

/** The ERP's frame (sidebar, header, a page of cards) drawn in grey while the ledger loads. */
export function AppSkeleton({ message, offline = false }: { message?: string; offline?: boolean }) {
  return (
    <div role="status" className="min-h-dvh bg-chrome md:flex">
      <span className="sr-only">{message ?? 'Loading the factory ledger…'}</span>
      <aside aria-hidden="true" className="hidden h-dvh w-60 shrink-0 flex-col gap-2 px-3 py-3 md:flex">
        <div className="flex items-center gap-2 p-1.5"><Bone className="size-6 rounded-md" /><Bone className="h-4 w-24" /></div>
        <Bone className="mt-1 h-8 w-full rounded-lg" />
        {[3, 5, 2, 1].map((count, group) => (
          <div key={group} className="mt-3 space-y-2">
            <Bone className="ml-2 h-3 w-16" />
            {Array.from({ length: count }, (_, index) => (
              <div key={index} className="flex items-center gap-2.5 px-2.5 py-1.5"><Bone className="size-4 rounded" /><Bone className="h-3.5 w-28" /></div>
            ))}
          </div>
        ))}
      </aside>
      <div className="min-w-0 flex-1 md:py-2 md:pr-2">
        <div className="erp-backdrop min-h-dvh md:min-h-[calc(100dvh-1rem)] md:rounded-xl md:shadow-(--panel-shadow)">
          <div aria-hidden="true" className="flex h-12 items-center justify-between gap-3 border-b border-line px-4 sm:px-6">
            <Bone className="h-4 w-28" />
            <div className="flex items-center gap-3"><Bone className="hidden h-8 w-64 rounded-lg sm:block" /><Bone className="size-7 rounded-full" /></div>
          </div>
          <div aria-hidden="true" className="mx-auto w-full max-w-[1360px] space-y-6 px-4 py-6 sm:px-8 sm:py-8">
            <div className="space-y-2"><Bone className="h-7 w-56" /><Bone className="h-4 w-72" /></div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }, (_, index) => (
                <div key={index} className="space-y-3 rounded-xl border border-line p-5"><Bone className="h-3.5 w-20" /><Bone className="h-7 w-32" /><Bone className="h-3 w-24" /></div>
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-[3fr_2fr]">
              <div className="space-y-3 rounded-xl border border-line p-5">
                <Bone className="h-4 w-32" />
                {Array.from({ length: 4 }, (_, index) => <div key={index} className="flex items-center gap-3"><Bone className="size-8 rounded-lg" /><div className="flex-1 space-y-1.5"><Bone className="h-3.5 w-1/2" /><Bone className="h-3 w-1/3" /></div></div>)}
              </div>
              <div className="space-y-3 rounded-xl border border-line p-5">
                <Bone className="h-4 w-24" />
                {Array.from({ length: 5 }, (_, index) => <Bone key={index} className="h-8 w-full rounded-lg" />)}
              </div>
            </div>
          </div>
          {offline && (
            <div className="fixed inset-x-0 bottom-5 flex justify-center px-4">
              <span className="inline-flex items-center gap-2 rounded-full bg-inverse px-3.5 py-2 text-xs font-medium text-white shadow-(--overlay-shadow)">
                <Spinner className="size-3.5" /> Reconnecting to the database
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
