'use client';

import { type InputHTMLAttributes } from 'react';
import { CalendarDays } from 'lucide-react';
import { fieldControlClass as procurementInputClass } from '@/components/ui/SearchableDropdown';
import { primaryBtnClass } from '@/components/ui/Primitives';
import { cn } from '@/lib/utils';

export { procurementInputClass };

export const documentEntryLayout = {
  width: 'max-w-6xl',
  body: 'sm:py-3',
  form: 'erp-split-form grid w-full gap-4 md:grid-cols-[minmax(0,9fr)_minmax(0,11fr)] lg:gap-5 [&_input]:py-1.5 [&_textarea]:py-1.5 [&_button.field-control]:min-h-9 [&_button.field-control]:py-1.5',
  fields: 'erp-split-fields min-w-0 space-y-2.5',
  label: 'block text-[13px] font-medium leading-snug text-[var(--accent-ink)]',
  heading: 'text-sm font-semibold leading-snug',
  addLine: cn(primaryBtnClass, 'dark:bg-[#111114] dark:text-white dark:ring-1 dark:ring-inset dark:ring-[#52525B] dark:hover:bg-[#27272A] disabled:opacity-100 disabled:text-white/55 disabled:hover:bg-[#111114] dark:disabled:text-white/55 dark:disabled:hover:bg-[#111114]'),
  pairedFields: 'grid grid-cols-2 gap-2.5',
  review: 'flex min-h-0 min-w-0 flex-col gap-2.5 rounded-xl border border-[#EBEBF0] bg-[#F8F8FA] p-3 dark:border-[#262833] dark:bg-[#181A22] sm:p-4',
  totals: 'shrink-0 space-y-1.5 border-t border-[#E4E4E9] pt-2 text-sm dark:border-[#2C2F3C]',
};

export function ProcurementDate({ type = 'date', ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { type?: 'date' | 'month' }) {
  return (
    <div className="relative">
      <input {...props} type={type} className={procurementInputClass + ' pr-9 dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-y-0 [&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-10 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0'} />
      <CalendarDays aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-[#71717A] dark:text-[#A1A1AA]" />
    </div>
  );
}

