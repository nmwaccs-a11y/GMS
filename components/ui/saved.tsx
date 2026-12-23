'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';

const DONE: Record<string, string> = {
  add: 'Added', apply: 'Applied', approve: 'Approved', cancel: 'Cancelled', close: 'Closed', create: 'Created', delete: 'Deleted',
  generate: 'Generated', issue: 'Issued', post: 'Posted', receive: 'Received', record: 'Recorded', remove: 'Removed',
  reverse: 'Reversed', save: 'Saved', send: 'Sent', submit: 'Submitted', update: 'Updated',
};

/** What a button says once its work is done: "Post adjustment" becomes "Posted". */
const doneWord = (label: string) => DONE[label.trim().split(/\s+/)[0]?.toLowerCase()] ?? 'Done';

const CHECK = 'M4.5 12.75l6 6 9-13.5';

/** The kit's success: the check draws itself and the word comes in letter by letter. */
export function SavedMark({ label }: { label: string }) {
  return <span className="erp-saved-mark">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path data-glass-draw="" d={CHECK} /></svg>
    <span aria-hidden="true">{Array.from(doneWord(label), (letter, index) =>
      <span key={index} data-glass-letter="" style={{ '--glass-c': index } as CSSProperties}>{letter}</span>)}</span>
    <span role="status" className="sr-only">{doneWord(label)}</span>
  </span>;
}

/** For a save that leaves its form on the page: call `show` when it worked and pass `saved` to the button. */
export function useSaved(): [saved: boolean, show: () => void] {
  const [saved, setSaved] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [saved, useCallback(() => {
    setSaved(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaved(false), 1400);
  }, [])];
}

const LEAVE = 130;
const HOLD = 480;

/**
 * Lets a closed dialog leave the screen. The dialog itself is already gone and its data saved; this is a picture of it
 * that takes no clicks or focus. After a save, the pressed button first turns into its success.
 */
export function leaveDialog(dialog: HTMLDialogElement, pressed: HTMLButtonElement | null) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = dialog.getBoundingClientRect();
  if (!box.width) return;
  const mark = 'data-just-saved';
  pressed?.setAttribute(mark, '');
  const picture = document.createElement('div');
  picture.className = dialog.className;
  for (const node of dialog.childNodes) picture.append(node.cloneNode(true));
  pressed?.removeAttribute(mark);
  // A second copy of an id or a radio group would confuse the page, and a frame would load again.
  picture.querySelectorAll('[id], [name], [form]').forEach(node => { for (const name of ['id', 'name', 'form']) node.removeAttribute(name); });
  picture.querySelectorAll('iframe').forEach(frame => frame.removeAttribute('src'));
  Object.assign(picture.style, { position: 'fixed', margin: '0', left: `${box.left}px`, top: `${box.top}px`,
    width: `${box.width}px`, height: `${box.height}px`, maxWidth: 'none', maxHeight: 'none' });

  const button = picture.querySelector<HTMLElement>(`[${mark}]`);
  if (button && pressed) {
    const word = doneWord(pressed.textContent ?? '');
    button.style.minWidth = `${pressed.offsetWidth}px`;
    button.dataset.saved = '';
    button.innerHTML = `<span class="erp-saved-mark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path data-glass-draw="" d="${CHECK}"></path></svg><span>${
      Array.from(word, (letter, index) => `<span data-glass-letter="" style="--glass-c:${index}">${letter}</span>`).join('')}</span></span>`;
  }

  document.querySelectorAll('.erp-leaving').forEach(node => node.remove());
  const layer = document.createElement('div');
  layer.className = 'erp-leaving';
  layer.popover = 'manual';
  layer.inert = true;
  layer.setAttribute('aria-hidden', 'true');
  layer.style.setProperty('--leave-after', `${button ? HOLD : 0}ms`);
  layer.append(picture);
  (dialog.closest('#workspace') ?? document.body).append(layer);
  layer.showPopover();
  const bodies = picture.querySelectorAll('.erp-dialog-body');
  dialog.querySelectorAll('.erp-dialog-body').forEach((body, index) => { if (bodies[index]) bodies[index].scrollTop = body.scrollTop; });
  // The strip kept for the scrollbar stays as dark as the page until the picture goes (app/globals.css).
  const root = document.documentElement;
  root.toggleAttribute('data-dialog-leaving', Boolean(button));
  if (button) setTimeout(() => { if (layer.isConnected) root.removeAttribute('data-dialog-leaving'); }, HOLD);
  setTimeout(() => layer.remove(), (button ? HOLD : 0) + LEAVE);
}
