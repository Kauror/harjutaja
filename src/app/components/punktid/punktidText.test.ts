import { describe, expect, it } from 'vitest';
import { missingPhoneHint, resultLabel } from '@/app/components/punktid/punktidText';
import type { GameSummary } from '@/lib/punktid/api';

describe('the line under the Punktid notifications switch', () => {
  it("names whose phone has notifications off: a child's own, or the parents' together", () => {
    expect(missingPhoneHint('janne')).toContain('Janne telefonis pole teavitusi veel sisse lülitatud');
    expect(missingPhoneHint('eneli')).toContain('Vanema telefonis');
  });
});

describe('the result of a finished game', () => {
  const game = (scores: [number, number], winnerSeat: 0 | 1 | null, endReason: GameSummary['endReason']) => ({ names: ['Kaspar', 'Henrik'], scores, winnerSeat, endReason }) as GameSummary;
  it('never gives the winner the score of the one who gave up', () => {
    expect(resultLabel(game([1, 0], 1, 'surrender'))).toBe('Henrik võitis (alla andnud), seis 1 : 0');
    expect(resultLabel(game([3, 1], 0, 'surrender'))).toBe('Kaspar võitis 3 : 1 (alla andnud)');
    expect(resultLabel(game([0, 0], 1, 'surrender'))).toBe('Henrik võitis 0 : 0 (alla andnud)');
    expect(resultLabel(game([2, 2], null, null))).toBe('Viik 2 : 2');
  });
});
