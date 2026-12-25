import { describe, expect, it } from 'vitest';
import { boardDots, pictureView } from '@/app/components/punktid/punktidPicture';

const inside = (view: ReturnType<typeof pictureView>, { x, y }: { x: number; y: number }) =>
  x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h * 0.72;

describe('the picture of a game on the Punktid front page', () => {
  it('reads the dots and the captured ones from the cells', () => {
    expect(boardDots('a.B..b...', 3)).toEqual([
      { x: 0, y: 0, seat: 0, captured: false },
      { x: 2, y: 0, seat: 1, captured: true },
      { x: 2, y: 1, seat: 1, captured: false }
    ]);
  });

  it('shows an empty board and a first dot at a fixed scale', () => {
    expect(pictureView([], 60).w).toBe(12);
    const view = pictureView([{ x: 3, y: 50 }], 60);
    expect(view.w).toBe(12);
    expect(view.x + view.w / 2).toBe(3);
  });

  it('shows every dot above the text when they fit', () => {
    const dots = [{ x: 20, y: 20 }, { x: 37, y: 24 }, { x: 28, y: 31 }];
    const view = pictureView(dots, 60);
    for (const dot of dots) expect(inside(view, dot)).toBe(true);
  });

  it('stays readable when the dots are far apart: the middle of most of them', () => {
    const cluster = Array.from({ length: 20 }, (_, i) => ({ x: 28 + (i % 5), y: 28 + Math.floor(i / 5) }));
    const view = pictureView([...cluster, { x: 0, y: 0 }, { x: 59, y: 59 }], 60);
    expect(view.w).toBe(22);
    for (const dot of cluster) expect(inside(view, dot)).toBe(true);
  });
});
