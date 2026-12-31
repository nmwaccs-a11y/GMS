'use client';

import { useSyncExternalStore } from 'react';
import { THEME_KEY } from './theme-script';

const listeners = new Set<() => void>();
const isDark = () => document.documentElement.classList.contains('dark');

function apply(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark);
  listeners.forEach(listener => listener());
}

// Another tab changed it.
const follow = (event: StorageEvent) => { if (event.key === THEME_KEY) apply(event.newValue === 'dark'); };

function subscribe(listener: () => void) {
  if (!listeners.size) window.addEventListener('storage', follow);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) window.removeEventListener('storage', follow);
  };
}

export function toggleDarkMode() {
  const dark = !isDark();
  apply(dark);
  try { window.localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light'); } catch { /* Kept for this visit only. */ }
}

/** Whether the ERP is dark. The choice is kept in this browser. */
export const useDarkMode = () => useSyncExternalStore(subscribe, isDark, () => false);
