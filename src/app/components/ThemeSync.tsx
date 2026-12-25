'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useLayoutEffect } from 'react';
import { applyStoredTheme, syncThemeBar } from '@/app/components/useTheme';
import { THEME_STORAGE_KEY } from '@/lib/theme';

// Once in the root layout: a second open tab follows the switch, and the
// browser's bar keeps the mode's colour when a page brings a new one.
export default function ThemeSync() {
  const pathname = usePathname();

  // If React ever rebuilds the whole page in the browser, <html> comes back
  // without the attribute the script in <head> set.
  useLayoutEffect(() => applyStoredTheme(), []);

  useEffect(() => {
    syncThemeBar();
  }, [pathname]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY || event.key === null) applyStoredTheme();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return null;
}
