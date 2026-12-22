'use client';

import { type InputHTMLAttributes } from 'react';
import { DateField } from '@/components/ui/DateField';
import { fieldControlClass as procurementInputClass } from '@/components/ui/SearchableDropdown';

export { procurementInputClass };

export const documentEntryLayout = {
  width: 'max-w-6xl',
  body: 'sm:py-3',
  form: 'erp-split-form grid w-full gap-4 md:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] lg:gap-5 [&_input]:py-1.5 [&_textarea]:py-1.5 [&_button.field-control]:min-h-9 [&_button.field-control]:py-1.5',
  fields: 'erp-split-fields min-w-0 space-y-2.5',
  label: 'block text-[13px] font-medium leading-snug text-[var(--accent-ink)]',
  heading: 'text-sm font-semibold leading-snug',
  pairedFields: 'grid grid-cols-2 gap-2.5',
  review: 'flex min-h-0 min-w-0 flex-col gap-3 rounded-xl border border-[var(--erp-card-border)] bg-[var(--erp-register-hover)] p-3 sm:p-4',
  totals: 'shrink-0 space-y-1.5 border-t border-[var(--erp-card-border)] pt-3 text-sm tabular-nums',
};

export function ProcurementDate(props: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  return <DateField {...props} className={procurementInputClass + ' dark:[color-scheme:dark]'} />;
}
