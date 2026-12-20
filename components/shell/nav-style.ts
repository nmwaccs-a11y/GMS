'use client';

import { useSyncExternalStore } from 'react';

/**
 * Which sidebar the app shows.
 * - 'branched': the tree menu with branch lines (components/shell/BranchedNav.tsx)
 * - 'classic':  the original sidebar list, kept unchanged in AppShell
 *
 * To roll back for everyone, set DEFAULT_NAV_STYLE to 'classic'.
 * Each person can also switch from the sidebar footer; their choice is kept in this browser.
 */
export type NavStyle = 'branched' | 'classic';
export const DEFAULT_NAV_STYLE: NavStyle = 'branched';

const STORAGE_KEY = 'gms_nav_style';
const listeners = new Set<() => void>();
let unsaved: NavStyle | null = null; // used when the browser refuses to store the choice

function read(): NavStyle {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return saved === 'branched' || saved === 'classic' ? saved : unsaved ?? DEFAULT_NAV_STYLE;
  } catch {
    return unsaved ?? DEFAULT_NAV_STYLE;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => { listeners.delete(listener); window.removeEventListener('storage', listener); };
}

export function setNavStyle(style: NavStyle) {
  unsaved = style;
  try { window.localStorage.setItem(STORAGE_KEY, style); } catch { /* private mode: kept for this visit only */ }
  listeners.forEach(listener => listener());
}

export function useNavStyle(): [NavStyle, (style: NavStyle) => void] {
  const style = useSyncExternalStore(subscribe, read, () => DEFAULT_NAV_STYLE);
  return [style, setNavStyle];
}
