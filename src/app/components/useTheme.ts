'use client';

import { useSyncExternalStore } from 'react';
import { parseTheme, THEME_BAR_COLOURS, THEME_STORAGE_KEY, type Theme } from '@/lib/theme';

// <html data-theme> is the one source of truth: the script in the layout sets
// it before React runs, and the styles read nothing else.
const listeners = new Set<() => void>();

const currentTheme = (): Theme => parseTheme(document.documentElement.dataset.theme);

// Punktid pages bring a black bar of their own; only the app's two bar colours
// are swapped for each other.
export function syncThemeBar() {
  const wanted = THEME_BAR_COLOURS[currentTheme()];
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    if (Object.values(THEME_BAR_COLOURS).includes(meta.content) && meta.content !== wanted) meta.content = wanted;
  }
}

function applyTheme(theme: Theme) {
  if (theme === 'dark') document.documentElement.dataset.theme = 'dark';
  else delete document.documentElement.dataset.theme;
  syncThemeBar();
  for (const listener of listeners) listener();
}

export function applyStoredTheme() {
  try {
    applyTheme(parseTheme(window.localStorage.getItem(THEME_STORAGE_KEY)));
  } catch {
    // Storage blocked: keep whatever the page shows now.
  }
}

export function setTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage blocked: the choice still holds until the page is reloaded.
  }
  applyTheme(theme);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, currentTheme, () => 'light');
}
