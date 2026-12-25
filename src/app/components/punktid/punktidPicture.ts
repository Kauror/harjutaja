import type { Seat } from '@/lib/punktid/engine';

// The small picture of a game on the Punktid front page (KO 25.12): which
// piece of the board it shows. Drawing only.

export type BoardDot = { x: number; y: number; seat: Seat; captured: boolean };

export function boardDots(cells: string, size: number): BoardDot[] {
  const list: BoardDot[] = [];
  for (let i = 0; i < cells.length; i += 1) {
    const c = cells[i];
    if (c === 'a' || c === 'b' || c === 'A' || c === 'B') {
      list.push({ x: i % size, y: Math.floor(i / size), seat: c === 'a' || c === 'A' ? 0 : 1, captured: c === 'A' || c === 'B' });
    }
  }
  return list;
}

// Height / width of the picture, in board units.
export const PICTURE_ASPECT = 0.87;
// How many points fit across: a new game is not blown up, a big one is not
// shrunk to dust.
const MIN_WIDTH = 12;
const MAX_WIDTH = 22;
// The text covers the picture's lower part: the dots are centred in the part
// above it.
const CLEAR_SHARE = 0.72;

// The piece of the board to show, centred on the dots: all of them when they
// fit, otherwise round their middle.
export function pictureView(dots: Array<{ x: number; y: number }>, size: number) {
  const middle = (size - 1) / 2;
  const xs = dots.length > 0 ? dots.map((dot) => dot.x) : [middle];
  const ys = dots.length > 0 ? dots.map((dot) => dot.y) : [middle];
  const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const wanted = Math.max(right - left + 2, (bottom - top + 2) / (PICTURE_ASPECT * CLEAR_SHARE));
  const fits = wanted <= MAX_WIDTH;
  const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
  const cx = fits ? (left + right) / 2 : mean(xs);
  const cy = fits ? (top + bottom) / 2 : mean(ys);
  const w = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, wanted));
  const h = w * PICTURE_ASPECT;
  return { x: cx - w / 2, y: cy - (h * CLEAR_SHARE) / 2, w, h };
}
