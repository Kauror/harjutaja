'use client';

import { setTheme, useTheme } from '@/app/components/useTheme';

// Light or dark for the whole app on this device. Both choices are visible and
// the chosen one is marked, so it is clear what a press will do.
export default function ThemeSwitch() {
  const theme = useTheme();
  return (
    <div className='theme-switch' role='group' aria-label='Välimus'>
      <button type='button' aria-label='Hele režiim' aria-pressed={theme === 'light'} onClick={() => setTheme('light')}><span aria-hidden>☀️</span></button>
      <button type='button' aria-label='Tume režiim' aria-pressed={theme === 'dark'} onClick={() => setTheme('dark')}><span aria-hidden>🌙</span></button>
    </div>
  );
}
