'use client';

import { useCallback, useState, type ComponentProps } from 'react';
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

/** Turns a SecondaryButton iris: the chosen one of a set, or the one action a row is waiting on. */
export const selectedButtonClass = 'border-transparent bg-accent text-white [&_svg]:text-white';

const secondaryClass =
  'erp-btn inline-flex h-9 max-w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3 text-center text-[13px] font-medium text-fg shadow-[0_1px_2px_rgb(20_20_30/5%)] select-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:text-fg-3';

/** White glass shades grey at the kit's own strength. A quiet action keeps a thinner rim. */
const QUIET = { light: 0.5, inner: 0.35, reflection: 0.3, bevel: 0.7, shadow: 0.7 };

/** Every other action, in white (dark mode: dark) glass. A native button, so `form`, `type` and `value` work as usual. */
export function SecondaryButton({ className, children, disabled, onPointerEnter, onFocus, ...rest }: ComponentProps<'button'>) {
  // A long register can hold a hundred of these. In a row the glass is made when it is first reached, not at rest.
  const [glass, setGlass] = useState(false);
  const place = useCallback((el: HTMLButtonElement | null) => { if (el && !el.closest('td, li')) setGlass(true); }, []);
  return (
    <button ref={place} data-glass-host="" disabled={disabled} className={cn(secondaryClass, className)} {...rest}
      onPointerEnter={event => { setGlass(true); onPointerEnter?.(event); }} onFocus={event => { setGlass(true); onFocus?.(event); }}>
      {glass && <GlassLayer material="tinted" pull={false} swell={!disabled} optics={QUIET} />}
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
