import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadTapMode, saveTapMode } from '@/app/components/punktid/punktidClient';

describe('Punktid tap mode', () => {
  const items = new Map<string, string>();
  beforeEach(() => {
    items.clear();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (key: string) => items.get(key) ?? null,
        setItem: (key: string, value: string) => { items.set(key, value); }
      }
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('is two taps until the player picks, and each player has their own', () => {
    expect(loadTapMode('henrik')).toBe('confirm');
    saveTapMode('henrik', 'direct');
    expect(loadTapMode('henrik')).toBe('direct');
    expect(loadTapMode('kaspar')).toBe('confirm');
    saveTapMode('henrik', 'confirm');
    expect(loadTapMode('henrik')).toBe('confirm');
  });

  it('falls back to two taps for a broken value or without storage', () => {
    items.set('punktid-tap-mode:henrik', 'x');
    expect(loadTapMode('henrik')).toBe('confirm');
    vi.stubGlobal('window', { get localStorage(): Storage { throw new Error('blocked'); } });
    expect(loadTapMode('henrik')).toBe('confirm');
    expect(() => saveTapMode('henrik', 'direct')).not.toThrow();
  });
});
