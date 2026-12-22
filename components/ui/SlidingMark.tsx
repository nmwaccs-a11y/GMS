'use client';

import { useLayoutEffect, useRef } from 'react';

/** For each `data-marks` element, the row or tab its mark was last in. */
const last = new WeakMap<Element, HTMLElement>();

/**
 * The highlight behind the chosen tab or menu row. Render it inside the chosen one, which it fills: it slides there
 * from the one chosen before within the nearest `data-marks` element. It holds no text, so nothing blurs on the way.
 */
export function SlidingMark({ className }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mark = ref.current;
    const row = mark?.parentElement;
    const box = mark?.closest('[data-marks]');
    if (!mark || !row || !box) return;
    const before = last.get(box);
    last.set(box, row);
    // Nothing is measured unless there is a move to show: measuring makes the browser lay out the page early.
    if (!before?.isConnected || before === row || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const from = before.getBoundingClientRect();
    const to = row.getBoundingClientRect();
    if (from.width) mark.animate([
      { translate: `${from.left - to.left}px ${from.top - to.top}px`, width: `${from.width}px`, height: `${from.height}px` },
      { translate: '0px 0px', width: `${to.width}px`, height: `${to.height}px` },
    ], { duration: 220, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  }, []);
  return <span ref={ref} aria-hidden="true" className={className} />;
}
