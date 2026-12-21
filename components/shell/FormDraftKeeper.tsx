'use client';

import { useEffect } from 'react';

/**
 * Keeps unsaved typing across a page reload.
 *
 * Works at the DOM level so no form has to opt in: it records the fields on the
 * open page and in the open dialog to sessionStorage (this tab only), remembers
 * which button opened the dialog, and on reload reopens it and puts the values back.
 * A draft is dropped when its dialog closes (saved or cancelled).
 *
 * Only fields the person typed in are kept: a field they never touched shows whatever the ledger holds
 * after the reload, which may include a colleague's newer change.
 */

const DIALOG_KEY = 'erp-draft:dialog';
const pageKey = (hash: string) => 'erp-draft:page:' + (hash || '#');

type Field = { key: string; kind: 'value' | 'checked' | 'choice'; value: string };
type DialogDraft = { hash: string; opener: string; fields: Field[] };

const CONTROLS = 'input, textarea, select, button[aria-haspopup="listbox"], button[role="checkbox"]';
const SKIP_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'file', 'password', 'image']);

function text(value: string | null | undefined) {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** A glass checkbox: a button that carries its state in aria-checked. */
const isGlassCheckbox = (el: Element) => el instanceof HTMLButtonElement && el.getAttribute('role') === 'checkbox';

function labelText(el: HTMLElement) {
  const label = (el as HTMLInputElement).labels?.[0];
  if (label) {
    const copy = label.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('input, textarea, select, button, [popover]').forEach(node => node.remove());
    const value = text(copy.textContent);
    if (value) return value;
  }
  return text(el.getAttribute('aria-label') || (el as HTMLInputElement).placeholder || el.getAttribute('name') || el.id);
}

function fieldsIn(root: Element) {
  const seen = new Map<string, number>();
  const out: { el: HTMLElement; key: string }[] = [];
  root.querySelectorAll<HTMLElement>(CONTROLS).forEach(el => {
    if (el.closest('[popover]') || el.getAttribute('aria-hidden') === 'true') return;
    if (el instanceof HTMLInputElement && SKIP_TYPES.has(el.type)) return;
    if (root.id === 'workspace' && el.closest('dialog')) return;
    const base = el.tagName + ':' + labelText(el);
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    out.push({ el, key: base + '#' + count });
  });
  return out;
}

const edited = new WeakSet<EventTarget>();

function snapshot(root: Element): Field[] {
  return fieldsIn(root).filter(({ el }) => (el instanceof HTMLButtonElement && !isGlassCheckbox(el)) || edited.has(el)).map(({ el, key }) => {
    if (isGlassCheckbox(el)) return { key, kind: 'checked', value: String(el.getAttribute('aria-checked') === 'true') };
    if (el instanceof HTMLButtonElement) return { key, kind: 'choice', value: text(el.textContent) };
    if (el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio')) return { key, kind: 'checked', value: String(el.checked) };
    return { key, kind: 'value', value: (el as HTMLInputElement).value };
  });
}

function setValue(el: HTMLElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype
    : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

const wait = (ms: number) => new Promise(resolve => window.setTimeout(resolve, ms));

async function waitFor<T>(find: () => T | null | undefined, timeout = 4000): Promise<T | null> {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const found = find();
    if (found) return found;
    await wait(100);
  }
  return null;
}

async function restore(root: () => Element | null, fields: Field[]) {
  // Several passes: choosing one option can reveal the next fields.
  for (let pass = 0; pass < 4; pass++) {
    const current = root();
    if (!current) return;
    const byKey = new Map(fieldsIn(current).map(entry => [entry.key, entry.el]));
    let changed = false;
    for (const field of fields) {
      const el = byKey.get(field.key);
      if (!el || !el.isConnected || (el as HTMLInputElement).disabled) continue;
      if (field.kind === 'choice' && el instanceof HTMLButtonElement) {
        if (text(el.textContent) === field.value) continue;
        el.click();
        const option = await waitFor(() => Array.from(document.querySelectorAll<HTMLElement>('[role="option"]'))
          .find(node => text(node.querySelector('span span')?.textContent ?? node.textContent) === field.value), 600);
        if (option) { option.click(); changed = true; await wait(80); }
        else el.click();
      } else if (field.kind === 'checked' && el instanceof HTMLInputElement) {
        if (String(el.checked) !== field.value) { el.click(); changed = true; }
      } else if (field.kind === 'checked' && isGlassCheckbox(el)) {
        if (el.getAttribute('aria-checked') !== field.value) { el.click(); changed = true; }
      } else if (field.kind === 'value' && (el as HTMLInputElement).value !== field.value) {
        setValue(el, field.value);
        changed = true;
      }
    }
    if (!changed) return;
    await wait(120);
  }
}

function read<T>(key: string): T | null {
  try { return JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as T | null; } catch { return null; }
}

function write(key: string, value: unknown) {
  try { window.sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Drafts are a convenience. */ }
}

function buttonName(button: HTMLElement) {
  return text(button.getAttribute('aria-label') || button.textContent);
}

export function FormDraftKeeper() {
  useEffect(() => {
    let lastClick: { name: string; time: number } | null = null;
    let dialogDraft: DialogDraft | null = null;
    let wasOpen = false;
    let restoring = true;
    let timer: number | undefined;

    const openDialog = () => document.querySelector<HTMLDialogElement>('dialog[open]');
    const workspace = () => document.getElementById('workspace');

    function save() {
      if (restoring) return;
      const dialog = openDialog();
      if (dialog && dialogDraft) {
        dialogDraft.fields = snapshot(dialog);
        write(DIALOG_KEY, dialogDraft);
      }
      const page = workspace();
      if (page) write(pageKey(window.location.hash), snapshot(page));
    }

    function scheduleSave(event?: Event) {
      if (event?.target) edited.add(event.target);
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 250);
    }

    function onClick(event: MouseEvent) {
      const button = (event.target as Element | null)?.closest?.('button');
      if (button && !button.closest('dialog')) lastClick = { name: buttonName(button), time: Date.now() };
      if (button && isGlassCheckbox(button)) edited.add(button);
      if (button?.closest('dialog, #workspace')) scheduleSave();
    }

    const observer = new MutationObserver(() => {
      const open = !!openDialog();
      if (open && !wasOpen) {
        dialogDraft = lastClick && Date.now() - lastClick.time < 2000 && lastClick.name
          ? { hash: window.location.hash, opener: lastClick.name, fields: [] } : null;
        if (dialogDraft && !restoring) write(DIALOG_KEY, dialogDraft);
      } else if (!open && wasOpen) {
        dialogDraft = null;
        if (!restoring) window.sessionStorage.removeItem(DIALOG_KEY);
      }
      wasOpen = open;
    });

    document.addEventListener('input', scheduleSave, true);
    document.addEventListener('change', scheduleSave, true);
    const afterSubmit = () => window.setTimeout(save, 500);
    document.addEventListener('submit', afterSubmit, true);
    document.addEventListener('reset', afterSubmit, true);
    document.addEventListener('click', onClick, true);
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });

    let cancelled = false;
    (async () => {
      // Let the saved ledger and the page from the address load first.
      await wait(500);
      const page = read<Field[]>(pageKey(window.location.hash));
      if (page?.length && !cancelled) await restore(workspace, page);

      const draft = read<DialogDraft>(DIALOG_KEY);
      if (draft && draft.hash === window.location.hash && !cancelled) {
        const opener = await waitFor(() => Array.from(document.querySelectorAll<HTMLButtonElement>('button'))
          .find(button => !button.closest('dialog') && button.offsetParent !== null && buttonName(button) === draft.opener));
        if (opener && !cancelled) {
          lastClick = { name: draft.opener, time: Date.now() };
          opener.click();
          const dialog = await waitFor(openDialog, 2000);
          if (dialog) {
            dialogDraft = { ...draft };
            await wait(150);
            await restore(openDialog, draft.fields);
          }
        }
        if (!openDialog()) window.sessionStorage.removeItem(DIALOG_KEY);
      }
      restoring = false;
      save();
    })();

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('input', scheduleSave, true);
      document.removeEventListener('change', scheduleSave, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('submit', afterSubmit, true);
      document.removeEventListener('reset', afterSubmit, true);
    };
  }, []);

  return null;
}
