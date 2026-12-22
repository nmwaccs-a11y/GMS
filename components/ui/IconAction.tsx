'use client';

import { useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from '@/components/ui/icons';
import { dangerIconButtonClass, iconButtonClass } from '@/components/ui/Glass';
import { cn } from '@/lib/utils';

/** An icon button with a tooltip. Row actions share one quiet colour; only one that removes something turns red. */
export function IconAction({ icon: Icon, label, hint, danger, className, iconClassName, onClick }: {
  icon: LucideIcon; label: string; hint: string; danger?: boolean; className?: string; iconClassName?: string; onClick: () => void;
}) {
  const tooltipId = useId();
  const [position, setPosition] = useState<{ left: number; top: number; width: number; above: boolean } | null>(null);

  useEffect(() => {
    if (!position) return;
    const dismiss = () => setPosition(null);
    window.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [position]);

  function showTooltip(button: HTMLButtonElement) {
    const { left, top, width: buttonWidth, bottom } = button.getBoundingClientRect();
    const width = Math.min(200, window.innerWidth - 16);
    const above = top >= 48;
    setPosition({
      left: Math.min(window.innerWidth - width - 8, Math.max(8, left + buttonWidth / 2 - width / 2)),
      top: above ? top - 6 : bottom + 6,
      width,
      above,
    });
  }

  return <>
    <button type="button" aria-label={label} aria-describedby={position ? tooltipId : undefined}
      onPointerEnter={event => { if (event.pointerType !== 'touch') showTooltip(event.currentTarget); }}
      onPointerLeave={event => { if (!event.currentTarget.matches(':focus-visible')) setPosition(null); }}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) showTooltip(event.currentTarget); }}
      onBlur={() => setPosition(null)}
      onKeyDown={event => { if (event.key === 'Escape') setPosition(null); }}
      onClick={() => { setPosition(null); onClick(); }}
      className={cn(danger ? dangerIconButtonClass : iconButtonClass, 'group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-focus)]', className)}>
      <Icon className={cn("size-4", iconClassName)} aria-hidden="true" />
    </button>
    {position && createPortal(
      <div className={cn('pointer-events-none fixed z-[60] flex justify-center', position.above && '-translate-y-full')}
        style={{ left: position.left, top: position.top, width: position.width }}>
        <span id={tooltipId} role="tooltip" className="rounded-md border border-line-strong bg-inverse px-2.5 py-1.5 text-center text-xs font-medium text-white shadow-md">
          {hint}
        </span>
      </div>, document.body)}
  </>;
}
