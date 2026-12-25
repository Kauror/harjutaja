import { readFileSync } from 'node:fs';
import path from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { parseTheme, THEME_SCRIPT, THEME_STORAGE_KEY } from './theme';

const app = (file: string) => readFileSync(path.join(__dirname, '../app', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

function runScript(getItem: (key: string) => string | null) {
  const dataset: Record<string, string> = {};
  runInNewContext(THEME_SCRIPT, { localStorage: { getItem }, document: { documentElement: { dataset } } });
  return dataset.theme;
}

describe('theme', () => {
  it('is light unless dark was chosen', () => {
    expect(parseTheme(null)).toBe('light');
    expect(parseTheme('nonsense')).toBe('light');
    expect(parseTheme('dark')).toBe('dark');
  });

  it('marks the page dark before the first paint, and survives blocked storage', () => {
    expect(runScript((key) => (key === THEME_STORAGE_KEY ? 'dark' : null))).toBe('dark');
    expect(runScript(() => 'light')).toBeUndefined();
    expect(runScript(() => { throw new Error('blocked'); })).toBeUndefined();
  });
});

describe('theme-dark.css', () => {
  const globals = app('globals.css');
  const dark = app('theme-dark.css');
  const defined = new Set([...globals.matchAll(/(--[\w-]+):/g)].map((match) => match[1]));
  const names = [...dark.matchAll(/(--[\w-]+):/g)].map((match) => match[1]);

  it('only overrides tokens that exist in globals.css', () => {
    expect(names.length).toBeGreaterThan(200);
    expect(names.filter((name) => !defined.has(name))).toEqual([]);
  });

  it('gives every palette colour used as text or as a pale surface a dark value', () => {
    // A new --c-* colour in a rule must be added to theme-dark.css too, or be a
    // solid that looks the same in both modes (the list below).
    const solids = /^--c-(on-fill|on-fill-soft|fill-|4865ff|36c27c|dd4b39|(amber|blue|green|red|pink)-500|orange-[46]00|pink-600|red-600)/;
    const rules = (globals + app('vanem/vanem.css'))
      .replace(/[^{}]*(:root|\.eluka-|\.ws-sheet)[^{}]*\{[^{}]*\}/g, '');
    const used = new Set([...rules.matchAll(/var\((--c-[\w-]+)/g)].map((match) => match[1]));
    expect([...used].filter((name) => !names.includes(name) && !solids.test(name))).toEqual([]);
  });
});
