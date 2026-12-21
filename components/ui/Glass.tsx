'use client';

import type { ComponentProps } from 'react';
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox';
import { setGlassTempo } from '@/components/liquid-glass/engine';
import { GlassLayer } from '@/components/liquid-glass/glass-layer';
import { cn } from '@/lib/utils';

// The kit's faster timings, which stay inside the ERP's motion budget (DESIGN.md).
setGlassTempo('quick');

// The glass takes its colour from this fill. It is also the whole look where WebGL2 is missing.
const primaryClass =
  'erp-btn inline-flex h-9 max-w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3.5 text-center text-[13px] font-medium text-white shadow-[0_1px_2px_rgb(20_20_60/24%)] select-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4';

/** The main action of a page or dialog, in tinted glass. A native button, so `form`, `type` and `value` work as usual. */
export function PrimaryButton({ className, children, disabled, ...rest }: ComponentProps<'button'>) {
  return (
    <button data-glass-host="" disabled={disabled} className={cn(primaryClass, className)} {...rest}>
      {/* Posting controls hold their place: the glass swells but cannot be dragged about. */}
      <GlassLayer material="tinted" pull={false} swell={!disabled} />
      {children}
    </button>
  );
}

/** PrimaryButton's look on a link. */
export function PrimaryLink({ className, children, ...rest }: ComponentProps<'a'>) {
  return (
    <a data-glass-host="" className={cn(primaryClass, className)} {...rest}>
      <GlassLayer material="tinted" pull={false} />
      {children}
    </a>
  );
}

/** A glass checkbox. Put it inside the `<label>` that names it. */
export function GlassCheckbox({ checked = false, ...rest }: Pick<ComponentProps<typeof Checkbox>, 'checked' | 'onChange' | 'name' | 'disabled'>) {
  // The canvas needs a literal colour: this is --accent-fill, the same in both themes.
  return <Checkbox {...rest} checked={checked} label="" size="sm" color="#5b5bd6" />;
}
