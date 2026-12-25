import { describe, expect, it } from 'vitest';
import { CAPTURE_LOOKS, CAPTURE_TIER_FROM, captureTier, pickCaptureLook } from '@/app/components/punktid/PunktidChrome';
import { edgeArrow, outlineFraction } from '@/app/components/punktid/PunktidBoard';

describe('Punktid capture effects', () => {
  it('grows with the number of dots one move catches', () => {
    expect([1, 2, 4, 5, 9, 10, 14, 15, 60].map(captureTier)).toEqual([1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
  it('starts each size at its first number of dots', () => {
    for (const tier of [1, 2, 3, 4, 5] as const) {
      expect(captureTier(CAPTURE_TIER_FROM[tier])).toBe(tier);
      if (tier > 1) expect(captureTier(CAPTURE_TIER_FROM[tier] - 1)).toBe(tier - 1);
    }
  });
});

describe('Punktid capture looks', () => {
  it('shows all three looks of the small sizes and never one twice running', () => {
    for (const tier of [1, 2] as const) {
      const seen = new Set<number>();
      let previous = null as ReturnType<typeof pickCaptureLook> | null;
      for (let i = 0; i < 200; i += 1) {
        const next = pickCaptureLook(tier, previous);
        expect(next).not.toBe(previous);
        seen.add(next);
        previous = next;
      }
      expect(seen.size).toBe(CAPTURE_LOOKS[tier]);
      expect(pickCaptureLook(tier, 2, () => 0.999)).not.toBe(2);
    }
  });
  it('has one look for the big sizes', () => {
    for (const tier of [3, 4, 5] as const) expect(pickCaptureLook(tier, 0)).toBe(0);
  });
});

describe('Punktid outline start', () => {
  const square: Array<[number, number]> = [[0, 0], [2, 0], [2, 2], [0, 2]];
  it('finds how far round the ring the new dot is', () => {
    expect(outlineFraction(square, { x: 0, y: 0 })).toBe(0);
    expect(outlineFraction(square, { x: 2, y: 2 })).toBeCloseTo(0.5, 5);
    expect(outlineFraction(square, { x: 0, y: 2 })).toBeCloseTo(0.75, 5);
  });
  it('starts at the beginning when the dot is not on the ring', () => {
    expect(outlineFraction(square, { x: 9, y: 9 })).toBe(0);
    expect(outlineFraction(square, null)).toBe(0);
  });
});

describe('Punktid edge arrow', () => {
  const view = { x: 10, y: 10, w: 10 };
  it('shows nothing for a point on screen', () => {
    expect(edgeArrow(view, 2, { x: 15, y: 20 })).toBeNull();
  });
  it('sits on the edge towards a point off screen and points at it', () => {
    const right = edgeArrow(view, 2, { x: 40, y: 20 })!;
    expect(right.left).toBeCloseTo(0.92, 5);
    expect(right.top).toBeCloseTo(0.5, 5);
    expect(right.angle).toBeCloseTo(0, 5);
    const up = edgeArrow(view, 2, { x: 15, y: 0 })!;
    expect(up.top).toBeCloseTo(0.08, 5);
    expect(up.angle).toBeCloseTo(-90, 5);
  });
});
