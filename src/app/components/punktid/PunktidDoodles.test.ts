import { describe, expect, it } from 'vitest';
import { BIG_SKULL_FROM, catchDoodle, idleDoodle, squareSkull, detectDoodles, heartbeatMove, sleepingDot, winDoodle, type Snapshot } from '@/app/components/punktid/PunktidDoodles';
import type { GameView } from '@/lib/punktid/api';
import { applyMove, newPosition, type PunktidPosition, type Seat } from '@/lib/punktid/engine';

const SIZE = 12;
const rules = { size: SIZE, target: null };
const ALL = { decor: true };
const RESTING = { decor: false };

function play(dots: Array<[Seat, number, number]>) {
  let position = newPosition(SIZE);
  let before = position;
  for (const [seat, x, y] of dots) {
    before = position;
    position = applyMove({ ...position, turn: seat }, seat, { kind: 'dot', x, y }, rules).position;
  }
  return { before: snapshot(before), after: view(position) };
}

const snapshot = (position: PunktidPosition): Snapshot => ({ cells: position.cells, size: position.size, scores: position.scores, moveCount: position.moveCount });
const view = (position: PunktidPosition): GameView => ({
  id: 'pk_test', kind: 'family', players: ['kaspar', 'janne'], names: ['Kaspar', 'Janne'], mySeat: 0, opponent: 'janne', mode: 'endless', target: null,
  status: 'running', turn: position.turn, myTurn: position.turn === 0, moveCount: position.moveCount, scores: position.scores, startedAt: '', lastMoveAt: null,
  finishedAt: null, winnerSeat: null, endReason: null, endOffer: null, rev: '', size: position.size, cells: position.cells, captures: position.captures,
  lastDot: position.lastDot, colors: ['blue', 'pink'], marks: ['circle', 'circle']
});
const kinds = (list: ReturnType<typeof detectDoodles>) => list.map((fx) => fx.kind);

describe('Punktid doodles', () => {
  it('draws one doodle for a catch, the same one every time, and the big skull from ten dots', () => {
    const seen = new Set<string>();
    for (let move = 1; move < 400; move += 1) {
      const kind = catchDoodle(1, move, move * 7);
      expect(catchDoodle(1, move, move * 7)).toBe(kind);
      seen.add(kind);
    }
    expect([...seen].sort()).toEqual(['chase', 'eye', 'ghost', 'lock', 'sad', 'skull', 'tomb', 'ufo']);
    expect(catchDoodle(BIG_SKULL_FROM, 5, 5)).toBe('bigskull');
    expect(catchDoodle(BIG_SKULL_FROM - 1, 5, 5)).not.toBe('bigskull');
    // The spider and the UFO are rare.
    const rare = Array.from({ length: 2000 }, (_, move) => catchDoodle(3, move, 40)).filter((kind) => kind === 'spider' || kind === 'ufo').length;
    expect(rare).toBeGreaterThan(0);
    expect(rare).toBeLessThan(2000 * 0.2);
  });

  it('draws nothing for an ordinary move, and a small catch gets its doodle only when the board has rested', () => {
    const quiet = play([[0, 2, 2], [1, 9, 9]]);
    expect(kinds(detectDoodles(quiet.before, quiet.after, RESTING))).toEqual([]);
    expect(kinds(detectDoodles(quiet.before, quiet.after, ALL)).filter((kind) => kind !== 'grid')).toEqual([]);

    const caught = play([[1, 5, 5], [0, 5, 4], [0, 4, 5], [0, 6, 5], [0, 5, 6]]);
    expect(caught.after.scores).toEqual([1, 0]);
    expect(detectDoodles(caught.before, caught.after, RESTING)).toEqual([]);
    const fx = kinds(detectDoodles(caught.before, caught.after, ALL));
    const kind = catchDoodle(1, caught.after.moveCount, 5 * SIZE + 5);
    // A skull stays on the paper instead; taking the lead brings the crown.
    expect(fx.filter((name) => name !== 'crown')).toEqual(kind === 'skull' ? [] : [kind]);
    expect(fx).toContain('crown');
  });

  it('always draws the doodle of a catch of five or more', () => {
    const ring: Array<[Seat, number, number]> = [[0, 5, 4], [0, 6, 4], [0, 7, 4], [0, 8, 4], [0, 9, 4], [0, 5, 6], [0, 6, 6], [0, 7, 6], [0, 8, 6], [0, 9, 6], [0, 4, 5], [0, 10, 5]];
    const five: Array<[Seat, number, number]> = [[1, 5, 5], [1, 6, 5], [1, 7, 5], [1, 8, 5], [1, 9, 5]];
    const { before, after } = play([...five, ...ring]);
    expect(after.scores).toEqual([5, 0]);
    const kind = catchDoodle(5, after.moveCount, after.captures[after.captures.length - 1].dots[0]);
    const drawn = kinds(detectDoodles(before, after, RESTING));
    // A skull or a flag stays on the paper instead.
    expect(drawn).toEqual(['skull', 'flag'].includes(kind) ? [] : [kind]);
  });

  it('draws a dot caught in the opponent\'s ring in the right colours, with the crown on the ring', () => {
    const doodles = new Map<string, number>();
    // Quiet moves far away first, so different move numbers pick different doodles.
    for (let quiet = 0; quiet < 12; quiet += 1) {
      const pad = Array.from({ length: quiet }, (_, i): [Seat, number, number] => [1, (i * 2) % SIZE, 9 + 2 * Math.floor((i * 2) / SIZE)]);
      const { before, after } = play([...pad, [0, 5, 4], [0, 4, 5], [0, 6, 5], [0, 5, 6], [1, 5, 5]]);
      expect(after.scores).toEqual([1, 0]);
      const list = detectDoodles(before, after, ALL);
      expect(list.find((fx) => fx.kind === 'crown')).toMatchObject({ seat: 0, x: 5, y: 4 });
      for (const fx of list) if (fx.kind !== 'crown' && 'seat' in fx) doodles.set(fx.kind, fx.seat);
    }
    expect(doodles.size).toBeGreaterThan(2);
    for (const [kind, seat] of doodles) expect([kind, seat]).toEqual([kind, ['ghost', 'sad', 'tomb'].includes(kind) ? 1 : 0]);
  });

  it('spreads idle squares on every side of the last dot, and off the edge of the board', () => {
    let state = 1;
    const random = () => { state = (state * 16807) % 2147483647; return state / 2147483647; };
    const big = 60;
    const board = (x: number, y: number) => ({ ...play([[0, 2, 2]]).after, size: big, cells: '.'.repeat(big * big), lastDot: { x, y, seat: 0 as Seat } });
    const squares = (x: number, y: number) => {
      const fx = idleDoodle(board(x, y), random, 'twinkle');
      return fx.kind === 'squares' ? fx.list : [];
    };
    const middle = squares(30, 30);
    for (const side of [(s: { x: number }) => s.x < 30, (s: { x: number }) => s.x > 30]) expect(middle.filter(side).length).toBeGreaterThan(8);
    for (const side of [(s: { y: number }) => s.y < 30, (s: { y: number }) => s.y > 30]) expect(middle.filter(side).length).toBeGreaterThan(8);
    for (const corner of [0, big - 1]) {
      const list = squares(corner, corner);
      expect(list.every((s) => s.x >= 0 && s.y >= 0 && s.x <= big - 2 && s.y <= big - 2)).toBe(true);
      expect(new Set(list.map((s) => `${s.x}:${s.y}`)).size).toBeGreaterThan(30);
    }
  });

  it('draws nothing for a position that is not exactly one dot further', () => {
    const { before, after } = play([[0, 2, 2], [1, 9, 9]]);
    expect(detectDoodles({ ...before, moveCount: before.moveCount - 1 }, after, ALL)).toEqual([]);
    expect(detectDoodles(snapshot(newPosition(SIZE)), { ...after, lastDot: null }, ALL)).toEqual([]);
  });

  it('wriggles a row of exactly five, twinkles a plus and beats in a block of four, unless they must rest', () => {
    const row = play([[0, 1, 1], [0, 2, 1], [0, 4, 1], [0, 5, 1], [0, 3, 1]]);
    expect(kinds(detectDoodles(row.before, row.after, ALL))).toContain('worm');
    expect(kinds(detectDoodles(row.before, row.after, RESTING))).not.toContain('worm');
    const six = play([[0, 1, 1], [0, 2, 1], [0, 4, 1], [0, 5, 1], [0, 6, 1], [0, 3, 1]]);
    expect(kinds(detectDoodles(six.before, six.after, ALL))).not.toContain('worm');
    const plus = play([[0, 5, 4], [0, 4, 5], [0, 6, 5], [0, 5, 6], [0, 5, 5]]);
    expect(kinds(detectDoodles(plus.before, plus.after, ALL))).toContain('star');
    const block = play([[0, 5, 5], [0, 6, 5], [0, 5, 6], [0, 6, 6]]);
    expect(kinds(detectDoodles(block.before, block.after, ALL))).toContain('heart');
  });

  it('runs the bolt only when a dot joins two walls into one of six or more', () => {
    const joined = play([[0, 1, 5], [0, 2, 5], [0, 3, 5], [0, 5, 5], [0, 6, 5], [0, 4, 5]]);
    expect(kinds(detectDoodles(joined.before, joined.after, ALL))).toContain('bolt');
    expect(kinds(detectDoodles(joined.before, joined.after, RESTING))).not.toContain('bolt');
    const grown = play([[0, 1, 5], [0, 2, 5], [0, 3, 5], [0, 4, 5], [0, 5, 5], [0, 6, 5]]);
    expect(kinds(detectDoodles(grown.before, grown.after, ALL))).not.toContain('bolt');
  });

  it('keeps the heartbeat to about one quiet move in twelve', () => {
    const beats = Array.from({ length: 1000 }, (_, move) => heartbeatMove(move)).filter(Boolean).length;
    expect(beats).toBeGreaterThan(40);
    expect(beats).toBeLessThan(130);
  });

  it('lights the winner\'s live dots and finds the sleeper\'s nearest dot', () => {
    const { after } = play([[0, 2, 2], [1, 9, 9], [0, 3, 3], [1, 8, 8]]);
    const win = winDoodle(after, 0);
    expect(win.kind === 'win' && win.dots.map((dot) => [dot.x, dot.y])).toEqual([[2, 2], [3, 3]]);
    // Seat 1 moved last, so seat 0 is to move: its dot nearest (8, 8) sleeps.
    expect(sleepingDot({ ...after, turn: 0 })).toMatchObject({ kind: 'zzz', seat: 0, x: 3, y: 3 });
  });

  it('stirs something near the last dot when the board is quiet, and only what the position allows', () => {
    let seed = 7;
    const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
    const quiet = play([[0, 2, 2], [1, 9, 9]]);
    const caught = play([[1, 5, 5], [0, 5, 4], [0, 4, 5], [0, 6, 5], [0, 5, 6]]);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i += 1) {
      // No caught dot: nothing can open an eye or let a ghost go.
      expect(['squares', 'ttt', 'pencil']).toContain(idleDoodle(quiet.after, random).kind);
      seen.add(idleDoodle(caught.after, random).kind);
    }
    expect([...seen].sort()).toEqual(['eye', 'ghost', 'pencil', 'squares', 'ttt']);
    expect(idleDoodle(caught.after, random, 'eye')).toMatchObject({ kind: 'eye', seat: 0, x: 5, y: 5 });
    expect(idleDoodle(caught.after, random, 'ghost')).toMatchObject({ kind: 'ghost', seat: 1, dots: [[5, 5]] });
    // Tic-tac-toe is played only where all sixteen points are free.
    for (let i = 0; i < 50; i += 1) {
      const game = idleDoodle(caught.after, random, 'ttt');
      if (game.kind !== 'ttt') continue;
      for (let dy = 0; dy <= 3; dy += 1) for (let dx = 0; dx <= 3; dx += 1) expect(caught.after.cells[(game.y + dy) * SIZE + game.x + dx]).toBe('.');
    }
    // Every lit square is on the board.
    for (const kind of ['cell', 'snake', 'wave', 'twinkle'] as const) {
      const fx = idleDoodle(caught.after, random, kind);
      expect(fx.kind).toBe('squares');
      if (fx.kind === 'squares') for (const s of fx.list) expect(s.x >= 0 && s.y >= 0 && s.x < SIZE - 1 && s.y < SIZE - 1).toBe(true);
    }
  });

  it('flashes a skull of squares over a catch of ten or more', () => {
    const skull = squareSkull(10, 10, 1);
    expect(skull).toHaveLength(32);
    expect(Math.min(...skull.map((s) => s.x))).toBe(7);
    expect(Math.max(...skull.map((s) => s.x))).toBe(13);
  });
});
