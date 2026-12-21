'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, AlertCircle, CheckCircle2, Clock, RotateCcw, FileText, Maximize2, Minimize2, Search } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { useReducedMotion } from 'motion/react';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { GlassLens } from '@/components/liquid-glass/glass-lens';

export function Card({
  children,
  className,
  interactive = false,
}: {
  children: React.ReactNode;
  className?: string;
  interactive?: boolean;
}) {
  return (
    <div
      className={cn(
        'rounded-xl border border-edge bg-surface shadow-(--erp-card-shadow)',
        interactive && 'transition-[border-color,box-shadow,translate] duration-200 ease-(--ease-out-quint) hover:shadow-(--erp-card-shadow-hover)',
        className
      )}
    >
      {children}
    </div>
  );
}

/**
 * Clean unboxed semantic status label with explicit icon + text (never hue-only, zero pill clutter).
 */
export function StatusLabel({
  status,
  label,
}: {
  status: string;
  label?: string;
}) {
  const normalized = status.toLowerCase();
  const display =
    label ??
    status
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  if (
    ['active', 'posted', 'approved', 'matched', 'paid', 'paid_cash', 'paid_bank', 'delivered', 'received'].includes(
      normalized
    )
  ) {
    return (
      <span className={cn(badgeClass, 'bg-success-soft text-success')}>
        <CheckCircle2 className="size-3.5 shrink-0" weight="fill" aria-hidden="true" />
        <span>{display}</span>
      </span>
    );
  }

  if (
    ['pending', 'pending_approval', 'partial', 'partially_received', 'ready_to_ship', 'dispatched', 'variance_review', 'open'].includes(
      normalized
    )
  ) {
    return (
      <span className={cn(badgeClass, 'bg-warning-soft text-warning')}>
        <Clock className="size-3.5 shrink-0" weight="fill" aria-hidden="true" />
        <span>{display}</span>
      </span>
    );
  }

  if (['reversed', 'rejected', 'missing_rate', 'unpaid', 'overdue', 'inactive', 'low_stock', 'out_of_stock'].includes(normalized)) {
    return (
      <span className={cn(badgeClass, 'bg-danger-soft text-danger')}>
        {normalized === 'reversed' ? (
          <RotateCcw className="size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="size-3.5 shrink-0" weight="fill" aria-hidden="true" />
        )}
        <span>{display}</span>
      </span>
    );
  }

  return (
    <span className={cn(badgeClass, 'bg-surface-3 text-fg-2')}>
      <FileText className="size-3.5 shrink-0" aria-hidden="true" />
      <span>{display}</span>
    </span>
  );
}

const badgeClass = 'inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-md pl-1.5 pr-2 text-xs font-medium';

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-balance text-[22px] font-semibold leading-7 tracking-[-0.02em] text-fg">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 max-w-2xl text-[13px] leading-5 text-fg-3">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex max-w-full flex-wrap items-center gap-2 lg:justify-end">{actions}</div>
      )}
    </header>
  );
}

export function RegisterToolbar({ children, label = 'Register filters' }: { children: React.ReactNode; label?: string }) {
  return <div role="group" aria-label={label}
    className="flex min-w-0 flex-wrap items-center justify-between gap-3">{children}</div>;
}

export function RegisterSearch({ label, placeholder, value, onChange }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void;
}) {
  return <div className="w-full min-w-0 sm:w-72">
    <GlassInput size="sm" type="search" aria-label={label} placeholder={placeholder} value={value} onValueChange={onChange}
      clearLabel="Clear search" start={<Search aria-hidden="true" />} className="w-full" inputClassName="[&::-webkit-search-cancel-button]:hidden" />
  </div>;
}

export function EntrySection({ title, children, className }: {
  title: string; children: React.ReactNode; className?: string;
}) {
  const headingId = React.useId();
  return <section aria-labelledby={headingId} className={cn('space-y-3 border-t border-line pt-4 first:border-t-0 first:pt-0', className)}>
    <h3 id={headingId} className="text-[13px] font-semibold text-fg">{title}</h3>
    {children}
  </section>;
}

export function PageTabs({
  tabs,
  active,
  onChange,
  label = 'Views',
}: {
  tabs: { id: string; label: string; count?: number }[];
  active: string;
  onChange: (id: string) => void;
  label?: string;
}) {
  const hasActive = tabs.some(tab => tab.id === active);
  const reduceMotion = useReducedMotion();
  const strip = React.useRef<HTMLDivElement>(null);
  const track = React.useRef<HTMLDivElement>(null);
  const [edges, setEdges] = React.useState({ start: false, end: false });
  const updateEdges = React.useCallback(() => {
    const el = strip.current;
    if (!el) return;
    const width = track.current?.offsetWidth ?? 0;
    const next = { start: el.scrollLeft > 2, end: el.scrollLeft + el.clientWidth < width - 2 };
    setEdges(prev => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);
  React.useEffect(() => {
    const el = strip.current;
    if (!el) return;
    updateEdges();
    const observer = new ResizeObserver(updateEdges);
    observer.observe(el);
    if (track.current) observer.observe(track.current);
    return () => observer.disconnect();
  }, [updateEdges, tabs.length]);
  React.useEffect(() => {
    // Keep the selected tab in view on narrow screens without moving the page vertically.
    const el = strip.current;
    const tab = el?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!el || !tab) return;
    const left = tab.offsetLeft - 16, right = tab.offsetLeft + tab.offsetWidth + 16;
    if (left < el.scrollLeft) el.scrollTo({ left, behavior: reduceMotion ? 'auto' : 'smooth' });
    else if (right > el.scrollLeft + el.clientWidth) el.scrollTo({ left: right - el.clientWidth, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [active, reduceMotion]);
  const scrolls = edges.start || edges.end;
  const fade = edges.start && edges.end
    ? '[mask-image:linear-gradient(to_right,transparent,#000_24px,#000_calc(100%-24px),transparent)]'
    : edges.end ? '[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent)]'
    : edges.start ? '[mask-image:linear-gradient(to_right,transparent,#000_28px)]' : '';
  return (
    // The strip scrolls and the track inside it does not, so the lens and its tabs always move together.
    <div ref={strip} onScroll={updateEdges}
      className={cn('erp-tabs-scroll inline-flex min-w-0 max-w-full rounded-lg', scrolls && 'overflow-x-auto overscroll-x-contain', fade)}>
    <div
      ref={track}
      role="tablist"
      aria-label={label}
      onKeyDown={event => {
        const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
        const index = options.findIndex(option => option === event.target);
        if (index < 0) return;
        const destinations: Partial<Record<string, number>> = {
          ArrowLeft: (index - 1 + options.length) % options.length,
          ArrowRight: (index + 1) % options.length,
          Home: 0,
          End: options.length - 1,
        };
        const next = destinations[event.key];
        if (next === undefined) return;
        event.preventDefault();
        options[next]?.focus();
      }}
      data-glass-host=""
      // The lens swells past the track, so only a strip that really scrolls clips it.
      className={cn('relative isolate inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-surface-3 p-0.5', scrolls && 'overflow-x-clip')}
    >
      <GlassLens value={hasActive ? active : null} orientation="horizontal" />
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            tabIndex={isActive || (!hasActive && tab === tabs[0]) ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              'relative h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-left text-[13px] font-medium select-none sm:h-7 sm:px-2.5',
              isActive ? 'text-fg [[data-glass-traveling]_&]:text-fg-3' : 'text-fg-3 hover:text-fg'
            )}
          >
            {isActive && <span aria-hidden="true" data-glass-highlight=""
              className="absolute inset-0 rounded-md bg-surface shadow-[0_1px_2px_rgb(0_0_0/8%),0_0_0_1px_var(--erp-card-border)] [[data-glass-moving]_&]:opacity-0" />}
            <span className="relative z-20">{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span className={cn('relative z-20 ml-1.5 text-xs tabular-nums', isActive ? 'text-fg-3' : 'text-fg-4')}>
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-4 grid size-10 place-items-center rounded-xl border border-line bg-surface-2 text-fg-3 shadow-(--erp-card-shadow)">
        <FileText className="size-5" aria-hidden="true" />
      </div>
      <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
      <p className="mt-1 max-w-sm text-[13px] leading-5 text-fg-3">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className={cn(secondaryBtnClass, 'mt-4')}
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
  compact = false,
  expandable = false,
  headerActions,
  bodyClassName,
  splitBody = false,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  compact?: boolean;
  expandable?: boolean;
  headerActions?: React.ReactNode;
  bodyClassName?: string;
  splitBody?: boolean;
  footer?: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const opener = document.activeElement;
    dialog.showModal();
    const fields = dialog.querySelectorAll<HTMLElement>(
      '.erp-dialog-body :is(input:not([type="hidden"], [type="checkbox"], [type="radio"], [readonly]), select, textarea:not([readonly]), button.field-control):not(:disabled, [aria-disabled="true"])'
    );
    const firstField = Array.from(fields).find(field => field.getClientRects().length);
    firstField?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected && !dialog.contains(opener)) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={dialogRef}
      aria-label={title}
      data-expanded={expanded || undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className={cn(
        'erp-entry-dialog m-auto w-[calc(100%_-_1rem)] max-h-[calc(100dvh_-_1rem)] overflow-clip rounded-2xl border border-line bg-surface text-fg sm:w-[calc(100%_-_2rem)] sm:max-h-[calc(100dvh_-_2rem)]',
        maxWidth,
        compact && 'procurement-dialog rounded-xl',
        splitBody && 'erp-split-dialog',
        expanded && 'h-dvh max-h-dvh w-full max-w-none rounded-none sm:max-h-dvh sm:w-full'
      )}
    >
      <div className={cn('erp-dialog-frame flex max-h-[calc(100dvh_-_1rem)] flex-col sm:max-h-[calc(100dvh_-_2rem)]', expanded && 'h-full max-h-full sm:max-h-full')}>
        <div className={cn('flex shrink-0 items-start justify-between gap-4 border-b border-line px-4 py-3.5 sm:px-5', compact && 'py-3',
          headerActions && 'grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex')}>
          <div>
            <h2 className="text-[15px] font-semibold leading-6 tracking-[-0.01em]">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-[13px] leading-5 text-fg-3">{subtitle}</p>
            )}
          </div>
          {headerActions && <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-2 sm:ml-auto">
            {headerActions}
          </div>}
          <div className="col-start-2 row-start-1 flex shrink-0 gap-1">
            {expandable && <button type="button" onClick={() => setExpanded(value => !value)}
              aria-label={expanded ? 'Restore dialog size' : 'Maximize dialog'}
              title={expanded ? 'Restore dialog size' : 'Maximize dialog'}
              className="flex size-7 items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-surface-3 hover:text-fg">
              {expanded ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
            </button>}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="flex size-7 cursor-pointer items-center justify-center rounded-md text-fg-3 transition-colors hover:bg-surface-3 hover:text-fg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className={cn('erp-dialog-body min-h-0 flex-1 overflow-y-auto p-4 sm:p-5', compact && 'sm:py-4', bodyClassName)}>{children}</div>
        {footer && <div className="shrink-0 border-t border-line bg-surface-2 px-4 py-3 sm:px-5">{footer}</div>}
      </div>
    </dialog>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-1 text-xs text-[var(--erp-danger)] flex items-center gap-1">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </p>
  );
}

export const primaryBtnClass =
  'erp-btn inline-flex h-9 max-w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3.5 text-center text-[13px] font-medium text-white shadow-[inset_0_1px_0_rgb(255_255_255/16%),0_1px_2px_rgb(20_20_60/24%),0_0_0_1px_rgb(60_60_170/60%)] transition-[background-color,scale,box-shadow] duration-150 ease-out enabled:hover:bg-accent-hover enabled:active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4';

export const secondaryBtnClass =
  'erp-btn inline-flex h-9 max-w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3 text-center text-[13px] font-medium text-fg shadow-[0_1px_2px_rgb(20_20_30/5%)] transition-[background-color,border-color,scale] duration-150 ease-out enabled:hover:border-line-strong enabled:hover:bg-surface-2 enabled:active:scale-[0.97] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:text-fg-3';

export const inputClass =
  'min-h-9 w-full min-w-0 rounded-lg border px-2.5 py-1.5 text-[13px] text-fg';
