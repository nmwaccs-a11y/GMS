'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, AlertCircle, CheckCircle2, Clock, RotateCcw, FileText, Maximize2, Minimize2, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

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
        'rounded-2xl border border-[var(--erp-card-border)] bg-[var(--erp-surface)] shadow-(--erp-card-shadow)',
        interactive && 'transition-[border-color,box-shadow] hover:border-[var(--erp-card-border-hover)] hover:shadow-(--erp-card-shadow-hover)',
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
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--erp-success)]">
        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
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
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] dark:text-[#FBBF24] whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{display}</span>
      </span>
    );
  }

  if (['reversed', 'rejected', 'missing_rate', 'unpaid', 'overdue', 'inactive', 'low_stock', 'out_of_stock'].includes(normalized)) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-[var(--erp-danger)]">
        {normalized === 'reversed' ? (
          <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>{display}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] dark:text-[#A1A1AA] whitespace-nowrap">
      <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{display}</span>
    </span>
  );
}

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
    <header className="mb-5 flex flex-col gap-4 border-b border-[var(--erp-card-border)] pb-5 lg:flex-row lg:items-end lg:justify-between">
      <div className="min-w-0">
        <h1 className="text-balance text-3xl font-semibold leading-tight tracking-[-0.045em] sm:text-4xl">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-[var(--erp-chart-caption)]">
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
  return <div className="relative w-full min-w-0 sm:w-72">
    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--erp-chart-caption)]" aria-hidden="true" />
    <input type="search" aria-label={label} placeholder={placeholder} value={value}
      onChange={event => onChange(event.target.value)} className={cn(inputClass, 'h-11 pl-9')} />
  </div>;
}

export function EntrySection({ title, children, className }: {
  title: string; children: React.ReactNode; className?: string;
}) {
  const headingId = React.useId();
  return <section aria-labelledby={headingId} className={cn('space-y-3 rounded-xl border border-[var(--erp-card-border)] bg-[var(--erp-surface)] p-4', className)}>
    <h3 id={headingId} className="text-sm font-semibold">{title}</h3>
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
  return (
    <div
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
      className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-[var(--erp-card-border)] bg-[var(--erp-navigation)] p-1"
    >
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
              'min-h-9 rounded-lg px-3 text-left text-[13px] font-medium transition-colors duration-150',
              isActive
                ? 'bg-[var(--accent-soft)] font-semibold text-[var(--accent-ink)]'
                : 'text-[var(--erp-chart-caption)] hover:bg-[var(--erp-surface)]'
            )}
          >
            {tab.label}
            {typeof tab.count === 'number' && (
              <span className="ml-1.5 text-[11px] font-mono tabular-nums text-[var(--erp-chart-caption)]">
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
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
    <div className="flex flex-col items-center justify-center text-center py-12 px-6">
      <div className="w-11 h-11 rounded-xl bg-[#F4F4F6] dark:bg-[#1F212B] flex items-center justify-center text-[#71717A] mb-3">
        <FileText className="w-5 h-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#111114] dark:text-white">{title}</h3>
      <p className="text-xs text-[#71717A] dark:text-[#9898A6] max-w-sm mt-1">{description}</p>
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
        'erp-entry-dialog m-auto w-[calc(100%_-_1rem)] max-h-[calc(100dvh_-_1rem)] overflow-clip rounded-2xl border border-[var(--erp-card-border)] bg-[var(--erp-surface)] text-[#111114] shadow-xl backdrop:bg-black/40 dark:text-white sm:w-[calc(100%_-_2rem)] sm:max-h-[calc(100dvh_-_2rem)]',
        maxWidth,
        compact && 'procurement-dialog rounded-xl',
        splitBody && 'erp-split-dialog',
        expanded && 'h-dvh max-h-dvh w-full max-w-none rounded-none sm:max-h-dvh sm:w-full'
      )}
    >
      <div className={cn('erp-dialog-frame flex max-h-[calc(100dvh_-_1rem)] flex-col sm:max-h-[calc(100dvh_-_2rem)]', expanded && 'h-full max-h-full sm:max-h-full')}>
        <div className={cn('flex shrink-0 items-start justify-between gap-4 border-b border-[var(--erp-card-border)] bg-[var(--erp-navigation)] px-4 py-4 sm:px-6', compact && 'py-3',
          headerActions && 'grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex')}>
          <div>
            <h2 className="text-lg font-semibold leading-tight tracking-tight">{title}</h2>
            {subtitle && (
              <p className="mt-1 text-sm text-[#52525B] dark:text-[#A1A1AA]">{subtitle}</p>
            )}
          </div>
          {headerActions && <div className="col-span-2 row-start-2 flex flex-wrap items-center gap-2 sm:ml-auto">
            {headerActions}
          </div>}
          <div className="col-start-2 row-start-1 flex shrink-0 gap-1">
            {expandable && <button type="button" onClick={() => setExpanded(value => !value)}
              aria-label={expanded ? 'Restore dialog size' : 'Maximize dialog'}
              title={expanded ? 'Restore dialog size' : 'Maximize dialog'}
              className="flex size-8 items-center justify-center rounded-lg text-[#71717A] transition-colors hover:bg-[#F4F4F6] hover:text-[#111114] dark:hover:bg-[#1F212B] dark:hover:text-white">
              {expanded ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
            </button>}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[#71717A] hover:text-[#111114] dark:hover:text-white hover:bg-[#F4F4F6] dark:hover:bg-[#1F212B] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className={cn('erp-dialog-body min-h-0 flex-1 overflow-y-auto p-4 sm:p-6', compact && 'sm:py-4', bodyClassName)}>{children}</div>
        {footer && <div className="shrink-0 border-t border-[var(--erp-card-border)] bg-[var(--erp-navigation)] px-4 py-3 sm:px-6">{footer}</div>}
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
  'inline-flex min-h-11 max-w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-fill)] px-4 py-2 text-center text-[13px] font-semibold text-white transition-[background-color,scale] duration-150 enabled:hover:bg-[var(--erp-action-hover)] enabled:active:scale-[0.985] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45';

export const secondaryBtnClass =
  'inline-flex min-h-10 max-w-full items-center justify-center gap-2 rounded-xl border border-[var(--erp-card-border)] bg-[var(--erp-surface)] px-3.5 py-2 text-center text-[13px] font-medium transition-[background-color,scale] duration-150 enabled:hover:bg-[var(--erp-navigation)] enabled:active:scale-[0.985] motion-reduce:active:scale-100 disabled:cursor-not-allowed disabled:opacity-45';

export const inputClass =
  'min-h-10 w-full min-w-0 rounded-xl border px-3 py-2 text-[13px] text-[#111114] dark:text-white';
