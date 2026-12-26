'use client';

import { useEffect } from 'react';

const numberInput = (target: EventTarget | null) => target instanceof HTMLInputElement && target.type === 'number' ? target : null;

/**
 * Number boxes change only by typing. Browsers also step them up and down with the mouse wheel and the arrow keys,
 * which quietly alters amounts while someone scrolls the page.
 */
export function NumberInputGuard() {
  useEffect(() => {
    const onWheel = (event: WheelEvent) => {
      const input = numberInput(event.target);
      if (!input || input.readOnly || document.activeElement !== input) return;
      // A read-only box ignores the wheel, so the page scrolls as usual and the cursor stays in the box.
      input.dataset.wheel = '';
      input.readOnly = true;
      window.setTimeout(() => {
        input.readOnly = false;
        delete input.dataset.wheel;
      });
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.key === 'ArrowUp' || event.key === 'ArrowDown') && numberInput(event.target)) event.preventDefault();
    };
    window.addEventListener('wheel', onWheel, { capture: true, passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('wheel', onWheel, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);
  return null;
}
