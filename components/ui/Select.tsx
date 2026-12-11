'use client';

import { useState } from 'react';
import { SearchableDropdown } from './SearchableDropdown';

type SelectOption = { value: string; label: string; detail?: string };

/**
 * Drop-in for a native <select> that uses the ERP's dropdown design.
 * Works controlled (value + onChange) or inside a form (name + defaultValue + required).
 */
export function Select({
  id, name, value, defaultValue = '', onChange, options, placeholder = 'Choose an option', required, disabled,
  className, triggerClassName, 'aria-label': ariaLabel, searchPlaceholder,
}: {
  id?: string;
  name?: string;
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  'aria-label'?: string;
  searchPlaceholder?: string;
}) {
  const [own, setOwn] = useState(defaultValue);
  const current = value ?? own;
  return (
    <div className={'relative min-w-0 ' + (className ?? '')}>
      <SearchableDropdown id={id} aria-label={ariaLabel} options={options} value={current} placeholder={placeholder}
        searchPlaceholder={searchPlaceholder} disabled={disabled} triggerClassName={triggerClassName}
        onChange={next => { if (value === undefined) setOwn(next); onChange?.(next); }} />
      {name && (
        <input tabIndex={-1} aria-hidden="true" name={name} value={current} required={required} disabled={disabled} onChange={() => {}}
          className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0" />
      )}
    </div>
  );
}
