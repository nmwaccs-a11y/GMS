'use client';

import type { FormEventHandler, ReactNode } from 'react';
import type { LucideIcon } from '@/components/ui/icons';
import { Modal, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';

export function PayrollConfigDialog({ formId, title, subtitle, saveLabel, error, onClose, onSubmit, children, preview }: {
  formId: string;
  title: string;
  subtitle?: string;
  saveLabel: string;
  error?: string;
  onClose: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
  preview: ReactNode;
}) {
  return <Modal open compact maxWidth="max-w-4xl" title={title} subtitle={subtitle} onClose={onClose}
    footer={<div className="flex flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="basis-full text-sm text-[var(--erp-danger)] sm:basis-auto sm:flex-1">{error}</p>}
      <button type="button" className={secondaryBtnClass} onClick={onClose}>Cancel</button>
      <PrimaryButton type="submit" form={formId}>{saveLabel}</PrimaryButton>
    </div>}>
    <form id={formId} onSubmit={onSubmit} className="grid items-start gap-4 md:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
      <div className="min-w-0 space-y-4">{children}</div>
      {preview}
    </form>
  </Modal>;
}

export function PayrollFormSection({ title, icon: Icon, children }: { title: string; icon: LucideIcon; children: ReactNode }) {
  return <section className="min-w-0 rounded-xl border border-[var(--erp-card-border)] bg-white dark:bg-surface">
    <h3 className="flex items-center gap-2 rounded-t-xl border-b border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] px-4 py-3 text-sm font-semibold">
      <Icon className="size-4 shrink-0 text-[var(--erp-chart-caption)]" aria-hidden="true" />{title}
    </h3>
    <div className="space-y-4 p-4">{children}</div>
  </section>;
}

export function PayrollPreview({ title, children }: { title: string; children: ReactNode }) {
  return <aside className="min-w-0 rounded-xl border border-[var(--erp-card-border)] bg-[var(--field-surface-muted)] p-4 sm:p-5">
    <h3 className="mb-4 text-sm font-semibold">{title}</h3>
    {children}
  </aside>;
}

export function PayrollPreviewRow({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 py-2 text-sm">
    <dt className="shrink-0 text-[var(--erp-chart-caption)]">{label}</dt>
    <dd className="min-w-0 text-right font-medium [overflow-wrap:anywhere]">{children}</dd>
  </div>;
}
