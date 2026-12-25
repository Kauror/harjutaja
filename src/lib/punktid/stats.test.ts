import { describe, expect, it } from 'vitest';
import { durationLabel, gameStats, statsRows } from '@/lib/punktid/stats';

describe('Punktid end-of-game stats', () => {
  it('counts dots by side, captured dots and the filled share', () => {
    const cells = 'aaB.' + 'b0.A' + '....' + '...1';
    const stats = gameStats(cells, [1, 1], '2026-12-19T10:00:00Z', '2026-12-19T10:12:30Z');
    expect(stats.dots).toEqual([3, 2]);
    expect(stats.totalDots).toBe(5);
    expect(stats.filledPercent).toBe(31.3);
    expect(stats.enclosed).toBe(4);
    expect(stats.captured).toBe(2);
    expect(stats.durationMs).toBe(750_000);
  });

  it('has no duration without both times', () => {
    expect(gameStats('....', [0, 0], null, '2026-12-19T10:00:00Z').durationMs).toBeNull();
    expect(gameStats('....', [0, 0], '2026-12-19T11:00:00Z', '2026-12-19T10:00:00Z').durationMs).toBeNull();
  });

  it('writes durations in Estonian short form', () => {
    expect(durationLabel(null)).toBe('–');
    expect(durationLabel(12_000)).toBe('12 s');
    expect(durationLabel(12 * 60_000 + 5_000)).toBe('12 min');
    expect(durationLabel(65 * 60_000)).toBe('1 h 5 min');
    expect(durationLabel(2 * 3_600_000)).toBe('2 h');
    expect(durationLabel(27 * 3_600_000)).toBe('1 p 3 h');
  });

  it('lists the rows of the end screen', () => {
    const rows = statsRows(['Kaspar', 'Janne'], gameStats('ab..', [0, 0], 0, 60_000), 2);
    expect(rows.map(([label]) => label)).toContain('Kaspar pani täppe');
    expect(Object.fromEntries(rows)['Laud täis']).toBe('50 % (2 / 4 punktist)');
  });
});
