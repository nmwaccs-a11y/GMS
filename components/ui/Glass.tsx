'use client';

import type { ComponentProps } from 'react';
import { GlassSwap } from '@/components/liquid-glass/glass-layer';
import { SavedMark } from '@/components/ui/saved';
import { cn } from '@/lib/utils';

// The glass itself (sheen, rim, hover and press) is the `glass-button` material in app/globals.css.
const buttonBase =
  'erp-btn glass-button inline-flex h-9 max-w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-center text-[13px] font-medium select-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4';

const primaryClass = cn(buttonBase, 'bg-accent px-4 text-white not-disabled:hover:bg-accent-hover');

const dangerClass = cn(buttonBase, 'glass-danger px-4 text-white');

const secondaryClass = cn(buttonBase, 'bg-surface px-3.5 text-fg not-disabled:hover:bg-surface-2 [&_svg]:text-fg-3');

/** Turns a SecondaryButton iris: the chosen one of a set, or the one action a row is waiting on. */
export const selectedButtonClass = 'bg-accent text-white not-disabled:hover:bg-accent-hover [&_svg]:text-white';

type ButtonProps = ComponentProps<'button'> & {
  /** This button saves and then closes its dialog, which leaves with a check on it. Submit buttons do so by themselves. */
  saves?: boolean;
  /** The save worked and the form stays: shows the check in place of the label (`useSaved`). */
  saved?: boolean;
  /** What the check says is taken from this label. Default: the button's own text. */
  savedLabel?: string;
};

function Button({ className, children, saves, saved = false, savedLabel, ...rest }: ButtonProps) {
  return <button className={className} data-saves={(saves ?? rest.type === 'submit') || undefined} data-saved={saved || undefined} {...rest}>
    <GlassSwap>{saved ? <SavedMark label={savedLabel ?? (typeof children === 'string' ? children : 'Save')} /> : children}</GlassSwap>
  </button>;
}

/** The main action of a page or dialog. A native button, so `form`, `type` and `value` work as usual.
 *  A label that changes (Save, Saving) comes in letter by letter, as in the kit's own buttons. */
export const PrimaryButton = ({ className, ...rest }: ButtonProps) => <Button className={cn(primaryClass, className)} {...rest} />;

/** Every other action. */
export const SecondaryButton = ({ className, ...rest }: ButtonProps) => <Button className={cn(secondaryClass, className)} {...rest} />;

/** The last step of removing, deleting or cancelling something. */
export const DangerButton = ({ className, ...rest }: ButtonProps) => <Button className={cn(dangerClass, className)} {...rest} />;

/** A round button that holds only an icon: give it an `aria-label`. */
export const iconButtonClass = 'glass-icon grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-fg-3 hover:bg-surface-3 hover:text-fg disabled:pointer-events-none disabled:opacity-30 [&_svg]:size-4';
export const dangerIconButtonClass = cn(iconButtonClass, 'hover:bg-danger-soft hover:text-danger');

/** PrimaryButton's look on a link. */
export function PrimaryLink({ className, children, ...rest }: ComponentProps<'a'>) {
  return <a className={cn(primaryClass, className)} {...rest}>{children}</a>;
}

/** The ERP's checkbox. Put it inside the `<label>` that names it. Without `onChange` the form reads it by `name`. */
export function GlassCheckbox({ checked = false, onChange, name, disabled }: {
  checked?: boolean; onChange?: (checked: boolean) => void; name?: string; disabled?: boolean;
}) {
  return <input type="checkbox" className="erp-checkbox" name={name} disabled={disabled}
    {...(onChange ? { checked, onChange: event => onChange(event.target.checked) } : { defaultChecked: checked })} />;
}

/** An on/off setting that applies at once. Put it inside the `<label>` that names it. */
export function GlassSwitch({ checked, onChange, disabled }: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return <input type="checkbox" role="switch" className="erp-switch" checked={checked} disabled={disabled}
    onChange={event => onChange(event.target.checked)} />;
}
