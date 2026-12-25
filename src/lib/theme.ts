// Light or dark, chosen with the switch and kept on this device. Light until
// someone presses it: the app looked this way before dark mode existed.
export type Theme = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'harjutaja-theme';

// The browser's own bar above the page (the installed app's status bar).
export const THEME_BAR_COLOURS: Record<Theme, string> = { light: '#1E9BF0', dark: '#111726' };

export function parseTheme(value: string | null | undefined): Theme {
  return value === 'dark' ? 'dark' : 'light';
}

// Runs in <head> before anything is painted, so a dark page never flashes
// white. Kept to one attribute; ThemeSwitch does the rest after hydration.
export const THEME_SCRIPT = `try{if(localStorage.getItem('${THEME_STORAGE_KEY}')==='dark')document.documentElement.dataset.theme='dark'}catch{}`;
