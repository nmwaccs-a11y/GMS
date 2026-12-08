'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, AlertCircle, CheckCircle2, Clock, RotateCcw, FileText, Maximize2, Minimize2 } from 'lucide-react';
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
        'rounded-2xl border border-[var(--erp-card-border)] bg-white shadow-(--erp-card-shadow) dark:bg-[#14151A]',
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
    <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 mb-5">
      <div className="min-w-0">
        <h1 className="text-[22px] font-semibold tracking-tight text-[#111114] dark:text-[#F4F4F6] text-balance">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[#52525B] dark:text-[#A1A1AA]">
            {subtitle}
          </p>
        )}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2.5 shrink-0 md:pt-0.5">{actions}</div>
      )}
    </div>
  );
}

export function PageTabs({
  tabs,
  active,
  onChange,
}: {
  tabs: { id: string; label: string; count?: number }[];
  active: string;
  onChange: (id: string) => void;
}) {
  return (
    <div
      role="tablist"
      className="inline-flex max-w-full flex-wrap items-center gap-1 p-1 rounded-xl bg-[#F4F4F6] dark:bg-[#1C1D24] border border-[#EBEBF0] dark:border-[#262833]"
    >
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={cn(
              'px-3.5 py-1.5 text-[13px] font-medium rounded-lg transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer',
              isActive
                ? 'bg-white dark:bg-[#272935] text-[#111114] dark:text-white shadow-[0_1px_2px_rgba(0,0,0,0.06)]'
                : 'text-[#6B7280] dark:text-[#9898A6] hover:text-[#111114] dark:hover:text-white'
            )}
          >
            {tab.label}
            {typeof tab.count === 'number' && (
              <span className="ml-1.5 text-[11px] font-mono tabular-nums text-[#8A8A96]">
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
          className="mt-4 px-4 py-2 text-xs font-medium rounded-xl bg-[#111114] dark:bg-white text-white dark:text-[#111114] hover:bg-[#27272A] dark:hover:bg-[#E4E4E7] transition-colors cursor-pointer whitespace-nowrap"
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
    dialog.showModal();
    return () => dialog.close();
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
        'm-auto w-[calc(100%_-_2rem)] max-h-[calc(100dvh_-_2rem)] overflow-clip rounded-2xl border border-[#EBEBF0] bg-white text-[#111114] shadow-xl backdrop:bg-black/40 dark:border-[#262833] dark:bg-[#14151A] dark:text-white',
        maxWidth,
        compact && 'procurement-dialog rounded-xl',
        splitBody && 'erp-split-dialog',
        expanded && 'h-dvh max-h-dvh w-full max-w-none rounded-none'
      )}
    >
      <div className={cn('erp-dialog-frame flex max-h-[calc(100dvh_-_2rem)] flex-col', expanded && 'h-full max-h-full')}>
        <div className={cn('flex shrink-0 items-start justify-between gap-4 border-b border-[#EBEBF0] px-4 py-4 dark:border-[#242630] sm:px-6', compact && 'py-3',
          headerActions && 'grid grid-cols-[minmax(0,1fr)_auto] gap-2 sm:flex')}>
          <div>
            <h2 className="text-base font-semibold text-[#111114] dark:text-white">{title}</h2>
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
        {footer && <div className="shrink-0 border-t border-[#EBEBF0] px-4 py-3 dark:border-[#242630] sm:px-6">{footer}</div>}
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
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium rounded-xl bg-[#111114] dark:bg-white text-white dark:text-[#111114] hover:bg-[#27272A] dark:hover:bg-[#E4E4E8] active:scale-[0.985] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-3.5 py-2 text-[13px] font-medium rounded-xl bg-white dark:bg-[#1A1C23] text-[#111114] dark:text-[#F4F4F6] border border-[#E4E4E9] dark:border-[#2C2F3C] hover:bg-[#F7F7F9] dark:hover:bg-[#232530] active:scale-[0.985] transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed';

export const inputClass =
  'w-full rounded-xl border px-3 py-2 text-[13px] text-[#111114] dark:text-white';
