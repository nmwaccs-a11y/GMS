'use client';

import { useRef, useState, type ComponentProps } from 'react';
import { CalendarDays } from '@/components/ui/icons';
import { GlassDateReel } from '@/components/liquid-glass/glass-date-reel';
import { GlassPopover, GlassPopoverContent, GlassPopoverTrigger } from '@/components/liquid-glass/glass-popover';
import { cn } from '@/lib/utils';

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/**
 * A date box you can type in, with a glass calendar button that opens rolling reels.
 * A native date input underneath, so it takes the same props and submits the same value.
 */
export function DateField({ className, ...rest }: Omit<ComponentProps<'input'>, 'type' | 'ref'>) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState<string | undefined>();

  function pick(value: string | null) {
    const el = input.current;
    if (!el || !value || el.value === value) return;
    // Through the native setter, so React, the form and the draft keeper all see it as typing.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  return (
    <span className="erp-date relative block min-w-0">
      <input ref={input} type="date" className={cn(className, 'pr-10')} {...rest} />
      <GlassPopover open={open} onOpenChange={next => {
        const value = input.current?.value ?? '';
        if (next) setStart(isDate(value) ? value : undefined);
        setOpen(next);
      }}>
        <GlassPopoverTrigger aria-label="Choose date" disabled={rest.disabled || rest.readOnly}
          className="absolute! right-1 top-1/2 size-7! -translate-y-1/2 gap-0! px-0! [&_svg]:size-3.5!">
          <CalendarDays aria-hidden="true" />
        </GlassPopoverTrigger>
        <GlassPopoverContent align="end" sideOffset={6} aria-label="Choose date" className="w-auto!">
          <GlassDateReel mode="date" intro={false} locale="en-GB" aria-label="Date" defaultValue={start}
            min={rest.min ? String(rest.min) : undefined} max={rest.max ? String(rest.max) : undefined} onValueChange={pick} />
        </GlassPopoverContent>
      </GlassPopover>
    </span>
  );
}
