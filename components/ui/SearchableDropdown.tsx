'use client';

import { useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, Search } from '@/components/ui/icons';
import { inputClass } from './Primitives';
import { cn } from '@/lib/utils';

export const fieldControlClass = cn(inputClass, 'field-control min-h-9 rounded-lg');

type Option = { value: string; label: string; detail?: string; selectedLabel?: string };

export function SearchableDropdown({
  id, 'aria-label': ariaLabel, className, triggerClassName, triggerContent, placeholder = 'Choose an option',
  searchPlaceholder = 'Search options', emptyMessage = 'No matching results', disabled, options, value, onChange, searchable, customText, onCustom, customDetail,
}: {
  /** Lets the person use text that matches no option. It is offered as the last choice while they type. */
  onCustom?: (text: string) => void;
  /** The typed text in use, shown in the closed box when no option is chosen. */
  customText?: string;
  customDetail?: string;
  /** Show the search box. Defaults to on for lists longer than six options. */
  searchable?: boolean;
  id?: string;
  'aria-label'?: string;
  className?: string;
  triggerClassName?: string;
  triggerContent?: ReactNode;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  options: Option[];
  value: string;
  onChange: (value: string) => void;
}) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const selected = options.find(option => option.value === value);
  const showSearch = searchable ?? (Boolean(onCustom) || options.length > 6);
  const typed = query.trim().replace(/\s+/g, ' ');
  const found = options.filter(option => (option.label + ' ' + (option.detail ?? '')).toLowerCase().includes(query.trim().toLowerCase()));
  const offerTyped = Boolean(onCustom && typed) && !options.some(option => option.label.trim().toLowerCase() === typed.toLowerCase());
  const matches: (Option & { custom?: boolean })[] = offerTyped
    ? [...found, { value: 'typed:' + typed, label: 'Use “' + typed + '”', detail: customDetail, custom: true }] : found;

  useLayoutEffect(() => {
    const button = trigger.current;
    const panel = popup.current;
    if (!open || !button || !panel) return;
    if (!panel.showPopover) {
      search.current?.focus({ preventScroll: true });
      return;
    }
    function position() {
      if (!button || !panel) return;
      const bounds = button.getBoundingClientRect();
      const width = Math.min(Math.max(bounds.width, 240), window.innerWidth - 16);
      const below = window.innerHeight - bounds.bottom - 12;
      const above = bounds.top - 12;
      const opensAbove = below < 205 && above > below;
      panel.style.position = 'fixed';
      panel.style.margin = '0';
      panel.style.left = Math.max(8, Math.min(bounds.left, window.innerWidth - width - 8)) + 'px';
      panel.style.right = 'auto';
      panel.style.width = width + 'px';
      panel.style.maxHeight = Math.max(0, opensAbove ? above : below) + 'px';
      panel.style.top = opensAbove ? 'auto' : bounds.bottom + 4 + 'px';
      panel.style.bottom = opensAbove ? window.innerHeight - bounds.top + 4 + 'px' : 'auto';
    }
    position();
    panel.showPopover();
    search.current?.focus({ preventScroll: true });
    function handleScroll(event: Event) {
      if (event.target instanceof Node && button && event.target.contains(button)) position();
    }
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', position);
    return () => {
      window.removeEventListener('scroll', handleScroll, true);
      window.removeEventListener('resize', position);
      if (panel.matches(':popover-open')) panel.hidePopover();
    };
  }, [open]);

  function openPicker() {
    setQuery('');
    setActive(Math.max(0, options.findIndex(option => option.value === value)));
    setOpen(true);
  }

  function closePicker() {
    trigger.current?.focus();
    setOpen(false);
  }

  function select(option: Option & { custom?: boolean }) {
    if (option.custom) onCustom?.(typed);
    else onChange(option.value);
    closePicker();
  }

  function handleSearchKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closePicker();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (matches[active]) select(matches[active]);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!matches.length) return;
      const next = (active + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length;
      setActive(next);
      event.currentTarget.ownerDocument.getElementById(listId + '-' + next)?.scrollIntoView({ block: 'nearest' });
    }
  }

  return (
    <div className={cn('relative min-w-0', className)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={trigger} id={id} type="button" disabled={disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined}
        className={cn(fieldControlClass, 'flex items-center justify-between gap-2 text-left', triggerClassName)}
        onClick={() => open ? closePicker() : openPicker()}
        onKeyDown={event => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            openPicker();
          }
        }}>
        {triggerContent ?? <span className={selected || customText ? 'truncate' : 'truncate text-fg-3 dark:text-fg-3'}>{selected?.selectedLabel ?? selected?.label ?? (customText || placeholder)}</span>}
        <ChevronDown aria-hidden="true" className={cn('size-3.5 shrink-0 text-fg-3 transition-transform duration-200 ease-(--ease-out-quint)', open && 'rotate-180')} />
      </button>
      {open && (
        <div ref={popup} popover="manual" data-glass-skip=""
          // A click inside the list must not reach a wrapping <label>, which would click the trigger and reopen the list.
          onClick={event => event.preventDefault()} className="erp-search-popover erp-no-scrollbar absolute inset-x-0 top-full z-20 mt-1 min-w-0 flex-col overflow-visible rounded-2xl border border-line bg-surface p-1.5 text-fg shadow-(--overlay-shadow) [&:popover-open]:flex">
          <div className={showSearch ? 'relative -mx-1.5 -mt-1.5 mb-1 shrink-0 border-b border-line' : 'sr-only'}>
            <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-fg-4" />
            <input ref={search} role="combobox" aria-label={placeholder} aria-expanded="true" aria-controls={listId} aria-autocomplete="list"
              aria-activedescendant={matches.length ? listId + '-' + active : undefined}
              placeholder={searchPlaceholder} className="erp-dropdown-search h-10 w-full pl-10 pr-3 text-[13px] text-fg placeholder:text-fg-4" value={query}
              onChange={event => { setQuery(event.target.value); setActive(0); }} onKeyDown={handleSearchKey} />
          </div>
          <div id={listId} role="listbox" aria-label={placeholder} className="erp-no-scrollbar relative max-h-56 min-h-0 overflow-y-auto overscroll-contain">
            {matches.map((option, index) => (
              <div key={option.value} id={listId + '-' + index} role="option" aria-selected={option.value === value}
                onMouseDown={event => event.preventDefault()} onMouseEnter={() => setActive(index)} onClick={() => select(option)}
                className={'flex cursor-pointer items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-[13px] ' + (active === index ? 'bg-surface-3' : '')}>
                <span className="min-w-0">
                  <span className="block leading-snug">{option.label}</span>
                  {option.detail && <span className="text-xs text-fg-3 dark:text-fg-3">{option.detail}</span>}
                </span>
                {option.value === value && <Check aria-hidden="true" className="size-3.5 shrink-0 text-accent" />}
              </div>
            ))}
          </div>
          {!matches.length && <p role="status" className="px-2.5 py-2 text-xs text-fg-3 dark:text-fg-3">{emptyMessage}</p>}
        </div>
      )}
    </div>
  );
}
