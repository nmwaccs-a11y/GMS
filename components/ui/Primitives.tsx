'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { X, AlertCircle, CheckCircle2, Clock, RotateCcw, FileText, Maximize2, Minimize2, Search } from '@/components/ui/icons';
import { cn } from '@/lib/utils';
import { motion, useReducedMotion } from 'motion/react';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { iconButtonClass, SecondaryButton } from '@/components/ui/Glass';
import { leaveDialog } from '@/components/ui/saved';

/** Every panel of the ERP: the kit's glass card, in the light `glass-card` material of app/globals.css. */
export function Card({ className, interactive = false, ...rest }: React.ComponentProps<typeof GlassCard> & { interactive?: boolean }) {
  return <GlassCard className={cn('glass-card rounded-2xl', interactive && 'glass-card-lift', className)} {...rest} />;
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

const badgeClass = 'glass-badge inline-flex h-[22px] items-center gap-1 whitespace-nowrap rounded-full pl-1.5 pr-2 text-xs font-medium';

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
        <div className="flex max-w-full flex-wrap items-center gap-2 lg:max-w-[65%] lg:shrink-0 lg:justify-end">{actions}</div>
      )}
    </header>
  );
}

export function RegisterToolbar({ children, label = 'Register filters' }: { children: React.ReactNode; label?: string }) {
  return <div role="group" aria-label={label}
    className="flex min-w-0 flex-wrap items-center justify-between gap-3">{children}</div>;
}

export function RegisterSearch({ label, placeholder, value, onChange, className, autoFocus }: {
  label: string; placeholder: string; value: string; onChange: (value: string) => void; className?: string; autoFocus?: boolean;
}) {
  return <div className={cn('w-full min-w-0 sm:w-72', className)}>
    <GlassInput size="sm" type="search" autoFocus={autoFocus} aria-label={label} placeholder={placeholder} value={value} onValueChange={onChange}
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
  const groupId = React.useId();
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
    // The strip scrolls; the track inside it keeps its full width.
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
      className="relative isolate inline-flex shrink-0 items-center glass-track gap-0.5 rounded-full bg-surface-3 p-0.5"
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
              'relative h-8 shrink-0 whitespace-nowrap rounded-md px-3 text-left text-[13px] font-medium select-none sm:h-7 sm:px-2.5',
              isActive ? 'text-fg' : 'text-fg-3 hover:text-fg'
            )}
          >
            {isActive && <motion.span layoutId={groupId} aria-hidden="true" transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 560, damping: 42, mass: 0.7 }}
              className="glass-button absolute inset-0 rounded-full bg-surface" />}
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
      <div className="mb-4 grid size-10 place-items-center glass-card rounded-xl text-fg-3">
        <FileText className="size-5" aria-hidden="true" />
      </div>
      <h3 className="text-[13px] font-semibold text-fg">{title}</h3>
      <p className="mt-1 max-w-sm text-[13px] leading-5 text-fg-3">{description}</p>
      {actionLabel && onAction && (
        <SecondaryButton
          type="button"
          onClick={onAction}
          className="mt-4"
        >
          {actionLabel}
        </SecondaryButton>
      )}
    </div>
  );
}

type ModalProps = {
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
};

/** The ERP's dialog. It is made anew each time it opens. */
export function Modal({ open, ...rest }: ModalProps & { open: boolean }) {
  return open ? <OpenModal {...rest} /> : null;
}

function OpenModal({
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
}: ModalProps) {

  const dialogRef = useRef<HTMLDialogElement>(null);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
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
  }, []);

  // As it closes, a picture of the dialog leaves the screen; one closed by its save shows the check first.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const opened = Date.now();
    let pressed: HTMLButtonElement | null = null;
    const onClick = (event: MouseEvent) => {
      const button = (event.target as Element).closest('button');
      pressed = button?.hasAttribute('data-saves') ? button : null;
      // A save closes its dialog within this click, unless it waits for a request and holds its button down meanwhile.
      // A refused save has done neither by now, so closing the dialog later is a cancel.
      setTimeout(() => { if (pressed && !pressed.disabled) pressed = null; });
    };
    const forget = () => { pressed = null; };
    dialog.addEventListener('click', onClick, true);
    dialog.addEventListener('cancel', forget, true);
    return () => {
      dialog.removeEventListener('click', onClick, true);
      dialog.removeEventListener('cancel', forget, true);
      if (!dialog.open || Date.now() - opened < 100) return;
      leaveDialog(dialog, pressed);
    };
  }, []);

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
              className={cn(iconButtonClass, 'size-7')}>
              {expanded ? <Minimize2 className="size-4" aria-hidden="true" /> : <Maximize2 className="size-4" aria-hidden="true" />}
            </button>}
            <button
              type="button"
              onClick={onClose}
              aria-label={`Close ${title}`}
              className={cn(iconButtonClass, 'size-7')}
            >
              <X aria-hidden="true" />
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

export const inputClass =
  'min-h-9 w-full min-w-0 rounded-lg border px-2.5 py-1.5 text-[13px] text-fg';
