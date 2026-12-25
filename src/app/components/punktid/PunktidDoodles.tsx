'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { GameView } from '@/lib/punktid/api';
import type { Seat } from '@/lib/punktid/engine';
import { hash01, sketchCross, sketchLine, sketchOutline } from '@/app/components/punktid/sketch';

// Small drawings that come alive on the Punktid board (KO 24.12): a dot lands
// with a pulse of light, the opponent's dot flies in, a catch draws one doodle
// (a skull, a ghost, a bomb, …), a rare shape of own dots wriggles or twinkles.
// All of it is pencil line in the players' own colours; nothing here changes
// the game. KO: they must stay special, so most are rare by rule or by a
// cooldown, and a catch draws one doodle, never several.

type XY = [number, number];

// The one doodle a catch draws.
export type CatchDoodle = 'eye' | 'tomb' | 'sad' | 'ghost' | 'skull' | 'lock' | 'ufo' | 'chase' | 'flames' | 'hatch' | 'flag' | 'spider' | 'bats' | 'bomb' | 'bigskull';

// What a catch of that many dots may draw, with how often (weights). The
// spider and the UFO are the rare ones; from 10 dots it is always the big skull.
const POOLS: Array<{ from: number; pool: Array<[CatchDoodle, number]> }> = [
  { from: 5, pool: [['skull', 3], ['bats', 3], ['bomb', 3], ['ghost', 2], ['flames', 2], ['hatch', 2], ['chase', 2], ['flag', 2], ['spider', 1], ['ufo', 1]] },
  { from: 2, pool: [['skull', 3], ['ghost', 3], ['sad', 2], ['flames', 2], ['lock', 2], ['hatch', 2], ['chase', 2], ['flag', 1], ['spider', 1], ['ufo', 1]] },
  { from: 1, pool: [['eye', 3], ['tomb', 3], ['sad', 2], ['ghost', 2], ['skull', 2], ['chase', 2], ['lock', 1], ['ufo', 1]] }
];
export const BIG_SKULL_FROM = 10;

// Which doodle the catch of move `move` draws: decided by the move itself, so
// both players see the same one and what stays on the paper (a skull, a flag)
// is still there after a reload. `dots` is all the dots that move caught and
// `cell` its first caught dot.
export function catchDoodle(dots: number, move: number, cell: number): CatchDoodle {
  if (dots >= BIG_SKULL_FROM) return 'bigskull';
  const { pool } = POOLS.find((entry) => dots >= entry.from) ?? POOLS[POOLS.length - 1];
  const total = pool.reduce((sum, [, weight]) => sum + weight, 0);
  let roll = hash01(move, cell, 77) * total;
  for (const [kind, weight] of pool) {
    roll -= weight;
    if (roll < 0) return kind;
  }
  return pool[0][0];
}

// One caught dot in four stays a skull; the others turn back into circles.
export function skullStays(cell: number) {
  return noise(cell, 11) < 0.25;
}

// The grid lights up like a heartbeat round about one quiet move in twelve,
// and only when the decorations have rested.
export function heartbeatMove(move: number) {
  return hash01(move, 12) < 0.08;
}

// Decorations are the icing, not the cake (KO 25.12: an animation on every
// dot is "way too much"). An ordinary move draws nothing. After anything has
// played, this many moves (of both players) pass before the next decoration:
// a shape coming alive, lightning, the heartbeat, a crown, the doodle of a
// small catch, an idle stir.
export const DECOR_COOLDOWN_MOVES = 24;
// A catch of this many dots always gets its doodle, cooldown or not.
export const CATCH_ALWAYS_FROM = 5;
// The opponent "sleeps" when the move has waited this long.
export const SLEEP_AFTER_MS = 6 * 60 * 60 * 1000;

type Grid = { cells: string; size: number };
export type Snapshot = Grid & { scores: readonly [number, number]; moveCount: number };

const at = (grid: Grid, x: number, y: number) => (x < 0 || y < 0 || x >= grid.size || y >= grid.size ? '' : grid.cells[y * grid.size + x]);
function noise(a: number, b: number) {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export type Doodle =
  | { kind: 'star' | 'crown' | 'heart' | 'lock' | 'bats' | 'bomb' | 'spider' | 'ufo' | 'zzz' | 'eye'; seat: Seat; x: number; y: number }
  | { kind: 'bolt'; seat: Seat; lines: Array<{ d: string; depth: number }> }
  | { kind: 'worm'; seat: Seat; dots: XY[]; px: number; py: number }
  | { kind: 'grid'; seat: Seat; rings: string[] }
  | { kind: 'chase'; seat: Seat; d: string }
  | { kind: 'squares'; list: Square[]; wink?: boolean }
  | { kind: 'ttt'; x: number; y: number; first: Seat }
  | { kind: 'pencil'; squares: Array<[number, number, Seat]> }
  | { kind: 'hatch'; seat: Seat; id: string; outline: XY[] }
  | { kind: 'ghost' | 'sad' | 'tomb'; seat: Seat; dots: XY[] }
  | { kind: 'flames'; seat: Seat; dots: Array<{ x: number; y: number; delay: number }> }
  | { kind: 'win'; seat: Seat; dots: Array<{ x: number; y: number; delay: number }> };

// The own dots joined to (x, y) through neighbours, up to `limit` of them.
function groupOf(grid: Grid, own: string, x: number, y: number, limit: number) {
  const seen = new Set([y * grid.size + x]);
  const queue: XY[] = [[x, y]];
  for (let head = 0; head < queue.length && seen.size < limit; head += 1) {
    const [fx, fy] = queue[head];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const cell = (fy + dy) * grid.size + fx + dx;
      if (at(grid, fx + dx, fy + dy) !== own || seen.has(cell)) continue;
      seen.add(cell);
      queue.push([fx + dx, fy + dy]);
    }
  }
  return seen;
}

// True when the new dot joins two walls of its own colour that were apart,
// into one of at least six dots: then the current runs along it.
function joinsWalls(before: Grid, own: string, x: number, y: number) {
  const groups: Array<Set<number>> = [];
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if ((dx === 0 && dy === 0) || at(before, x + dx, y + dy) !== own) continue;
    const cell = (y + dy) * before.size + x + dx;
    if (!groups.some((group) => group.has(cell))) groups.push(groupOf(before, own, x + dx, y + dy, 200));
  }
  return groups.length >= 2 && groups.reduce((sum, group) => sum + group.size, 1) >= 6;
}

function boltLines(after: Grid, own: string, x: number, y: number) {
  const seen = new Set([y * after.size + x]);
  let front: XY[] = [[x, y]];
  const lines: Array<{ d: string; depth: number }> = [];
  for (let depth = 0; depth < 9 && front.length > 0 && lines.length < 48; depth += 1) {
    const next: XY[] = [];
    for (const [fx, fy] of front) for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const nx = fx + dx;
      const ny = fy + dy;
      if (at(after, nx, ny) !== own || seen.has(ny * after.size + nx)) continue;
      seen.add(ny * after.size + nx);
      next.push([nx, ny]);
      const bend = (k: number) => (noise(fx * 7 + nx + k, fy * 5 + ny) - 0.5) * 0.34;
      lines.push({ depth, d: `M${fx} ${fy}L${(fx + dx / 3 - dy * bend(1)).toFixed(2)} ${(fy + dy / 3 + dx * bend(1)).toFixed(2)}L${(fx + (2 * dx) / 3 - dy * bend(2)).toFixed(2)} ${(fy + (2 * dy) / 3 + dx * bend(2)).toFixed(2)}L${nx} ${ny}` });
    }
    front = next;
  }
  return lines;
}

// The grid lines round the dot in round rings: a piece of grid line belongs
// to the ring its middle lies in.
function gridRings(x: number, y: number) {
  const rings: string[] = ['', '', '', '', ''];
  const ring = (mx: number, my: number) => Math.floor(Math.hypot(mx, my) - 0.2);
  for (let dy = -6; dy <= 6; dy += 1) for (let dx = -6; dx <= 6; dx += 1) {
    const right = ring(dx + 0.5, dy);
    const down = ring(dx, dy + 0.5);
    if (right >= 0 && right < 5) rings[right] += sketchLine(x + dx, y + dy, x + dx + 1, y + dy, dx * 31 + dy);
    if (down >= 0 && down < 5) rings[down] += sketchLine(x + dx, y + dy, x + dx, y + dy + 1, dx * 17 + dy * 3);
  }
  return rings;
}

export type DoodleRules = {
  // The cooldown has passed: a decoration may play.
  decor: boolean;
};

// What the move that led from `before` to `after` draws. Pure: the same
// positions give the same doodles.
export function detectDoodles(before: Snapshot, after: GameView, rules: DoodleRules): Doodle[] {
  const last = after.lastDot;
  if (!last || after.moveCount !== before.moveCount + 1 || at(before, last.x, last.y) !== '.') return [];
  const { x, y, seat } = last;
  const own = seat === 0 ? 'a' : 'b';
  const list: Doodle[] = [];

  const fresh = after.captures.filter((capture) => capture.move === after.moveCount && capture.dots.length > 0 && capture.outline.length > 0);
  const caught = fresh.flatMap((capture) => capture.dots).map((cell): XY => [cell % after.size, Math.floor(cell / after.size)]);
  if (caught.length > 0 && (rules.decor || caught.length >= CATCH_ALWAYS_FROM)) {
    // Not always the mover: a dot put into the opponent's ring is caught at once.
    const by = fresh[0].by;
    const victim: Seat = by === 0 ? 1 : 0;
    const xs = fresh.flatMap((capture) => capture.outline.map((point) => point[0]));
    const ys = fresh.flatMap((capture) => capture.outline.map((point) => point[1]));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const kind = catchDoodle(caught.length, after.moveCount, fresh[0].dots[0]);
    if (kind === 'eye' || kind === 'ufo') list.push({ kind, seat: by, x: caught[caught.length - 1][0], y: caught[caught.length - 1][1] });
    else if (kind === 'ghost' || kind === 'sad' || kind === 'tomb') list.push({ kind, seat: victim, dots: caught });
    else if (kind === 'lock' || kind === 'bats' || kind === 'bomb' || kind === 'spider') list.push({ kind, seat: kind === 'bats' ? victim : by, x: cx, y: cy });
    else if (kind === 'chase') for (const capture of fresh) list.push({ kind, seat: by, d: sketchOutline(capture.outline) });
    else if (kind === 'hatch') fresh.forEach((capture, index) => list.push({ kind, seat: by, id: `pk-d-clip-${after.moveCount}-${index}`, outline: capture.outline }));
    else if (kind === 'flames') list.push({ kind, seat: by, dots: fresh.flatMap((capture) => {
      // The fire starts at the new dot and runs both ways round the ring.
      const start = Math.max(0, capture.outline.findIndex((point) => point[0] === x && point[1] === y));
      const n = capture.outline.length;
      return capture.outline.map((point, i) => ({ x: point[0], y: point[1], delay: Math.min((i - start + n) % n, (start - i + n) % n) * 0.07 }));
    }) });
    // A big catch flashes a skull laid out of squares before the drawn one settles in.
    else if (kind === 'bigskull') list.push({ kind: 'squares', list: squareSkull(cx, cy, victim) });
    // skull, flag and bigskull belong to the paper (paperDoodles).
  }

  // The crown sits on the new dot, or, when the mover was the one caught, on
  // the top of the ring that caught it.
  const lead = (scores: readonly [number, number]): Seat | null => (scores[0] === scores[1] ? null : scores[0] > scores[1] ? 0 : 1);
  const leader = lead(after.scores);
  if (rules.decor && leader !== null && leader !== lead(before.scores)) {
    const [crownX, crownY] = leader === seat || fresh.length === 0 ? [x, y] : fresh[0].outline.reduce((best, point) => (point[1] < best[1] ? point : best));
    list.push({ kind: 'crown', seat: leader, x: crownX, y: crownY });
  }

  // At most one of these, and only on a move that shows nothing else.
  if (rules.decor && list.length === 0) {
    const shape = shapeDoodle(after, own, seat, x, y);
    const lines = !shape && joinsWalls(before, own, x, y) ? boltLines(after, own, x, y) : [];
    if (shape) list.push(shape);
    else if (lines.length > 0) list.push({ kind: 'bolt', seat, lines });
    else if (heartbeatMove(after.moveCount)) list.push({ kind: 'grid', seat, rings: gridRings(x, y) });
  }
  return list;
}

// A shape of own dots the new dot completes: a row of exactly five, a plus,
// or a block of four.
function shapeDoodle(after: Grid, own: string, seat: Seat, x: number, y: number): Doodle | null {
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const run: XY[] = [[x, y]];
    for (let k = 1; at(after, x + dx * k, y + dy * k) === own; k += 1) run.push([x + dx * k, y + dy * k]);
    for (let k = 1; at(after, x - dx * k, y - dy * k) === own; k += 1) run.unshift([x - dx * k, y - dy * k]);
    if (run.length === 5) {
      const length = Math.hypot(dx, dy);
      return { kind: 'worm', seat, dots: run, px: -dy / length, py: dx / length };
    }
  }
  const plus = ([cx, cy]: XY) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => at(after, cx + dx, cy + dy) === own);
  const centre = ([[x, y], [x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as XY[]).find(plus);
  if (centre) return { kind: 'star', seat, x: centre[0], y: centre[1] };
  const corner = ([[0, 0], [-1, 0], [0, -1], [-1, -1]] as XY[]).find(([dx, dy]) => [[0, 0], [1, 0], [0, 1], [1, 1]].every(([ex, ey]) => at(after, x + dx + ex, y + dy + ey) === own));
  if (corner) return { kind: 'heart', seat, x: x + corner[0] + 0.5, y: y + corner[1] + 0.5 };
  return null;
}

// The winner's dots light up in a wave from the last dot.
export function winDoodle(game: GameView, seat: Seat): Doodle {
  const from = game.lastDot ?? { x: game.size / 2, y: game.size / 2 };
  const own = seat === 0 ? 'a' : 'b';
  const dots: Array<{ x: number; y: number; delay: number }> = [];
  for (let i = 0; i < game.cells.length; i += 1) {
    if (game.cells[i] !== own) continue;
    const x = i % game.size;
    const y = Math.floor(i / game.size);
    dots.push({ x, y, delay: Math.min(1.6, Math.hypot(x - from.x, y - from.y) * 0.09) });
  }
  return { kind: 'win', seat, dots };
}

// The dot of the player to move that lies nearest the last dot: it sleeps
// when the move has waited long, in that player's own colour, and keeps
// sleeping until the next move replaces the doodles (KO 25.12).
export function sleepingDot(game: GameView): Doodle | null {
  if (!game.lastDot) return null;
  const own = game.turn === 0 ? 'a' : 'b';
  let best: XY | null = null;
  let bestFar = Infinity;
  for (let i = 0; i < game.cells.length; i += 1) {
    if (game.cells[i] !== own) continue;
    const far = Math.hypot((i % game.size) - game.lastDot.x, Math.floor(i / game.size) - game.lastDot.y);
    if (far < bestFar) [best, bestFar] = [[i % game.size, Math.floor(i / game.size)], far];
  }
  return best ? { kind: 'zzz', seat: game.turn, x: best[0], y: best[1] } : null;
}

// When nothing has happened for a while, something small stirs on the board
// (KO 25.12, picked from a mockup): a square of the grid winks, a wave of
// light rolls across, a snake of squares crawls by, the pencil plays
// tic-tac-toe in an empty corner, hatches a few squares, or squares twinkle
// here and there; a caught dot may open an eye or let a ghost go. All near the
// last dot, where the players are looking. `random` gives numbers in [0, 1).
export const IDLE_FIRST_MS: readonly [number, number] = [30_000, 40_000];
export const IDLE_EVERY_MS: readonly [number, number] = [180_000, 360_000];
// Not on every turn: most turns stay quiet, or it distracts (KO 25.12).
export const IDLE_TURN_CHANCE = 0.4;
const IDLE_REACH = 8;
export type IdleKind = 'cell' | 'eye' | 'ghost' | 'hatch' | 'twinkle' | 'snake' | 'ttt' | 'wave';
const IDLE_WEIGHTS: Array<[IdleKind, number]> = [['cell', 3], ['eye', 2], ['ghost', 2], ['hatch', 2], ['twinkle', 2], ['snake', 2], ['ttt', 1], ['wave', 1]];

// One grid square, lit: `tone` 0 or 1 is a player's colour, 2 is white.
export type Square = { x: number; y: number; tone: 0 | 1 | 2; delay: number; dur: number; hold?: boolean };

// A skull laid out of squares: flashes over a catch of ten or more.
const SQUARE_SKULL = ['.XXXXX.', 'XXXXXXX', 'X..X..X', 'X..X..X', 'XXX.XXX', '.XXXXX.', '.X.X.X.'];
export function squareSkull(cx: number, cy: number, tone: 0 | 1): Square[] {
  const list: Square[] = [];
  const [x0, y0] = [Math.round(cx - 3.5), Math.round(cy - 3.5)];
  SQUARE_SKULL.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === 'X') list.push({ x: x0 + x, y: y0 + y, tone, delay: 0.35 + noise(x, y) * 0.5, dur: 2, hold: true });
  }));
  return list;
}

export function idleDoodle(game: GameView, random: () => number = Math.random, only?: IdleKind): Doodle {
  const { size } = game;
  const focus = game.lastDot ?? { x: Math.floor(size / 2), y: Math.floor(size / 2) };
  const live: Array<[number, number, Seat]> = [];
  const caught: Array<[number, number, Seat]> = [];
  for (let i = 0; i < game.cells.length; i += 1) {
    const c = game.cells[i];
    if (c !== 'a' && c !== 'b' && c !== 'A' && c !== 'B') continue;
    const x = i % size;
    const y = Math.floor(i / size);
    if (Math.abs(x - focus.x) > IDLE_REACH || Math.abs(y - focus.y) > IDLE_REACH) continue;
    (c === 'a' || c === 'b' ? live : caught).push([x, y, c === 'a' || c === 'A' ? 0 : 1]);
  }
  const whole = (span: number) => Math.floor(random() * span);
  const pick = <T,>(list: T[]) => list[Math.min(list.length - 1, whole(list.length))];
  const clamp = (value: number) => Math.max(0, Math.min(size - 2, value));
  // A square up to `reach` away from the last dot on either side, kept on the
  // board by the choice itself, so squares do not pile up on its edge.
  const near = (middle: number, reach: number) => {
    const from = Math.max(0, middle - reach);
    return from + whole(Math.min(size - 2, middle + reach) - from + 1);
  };
  const tone = (): 0 | 1 => (random() < 0.5 ? 0 : 1);
  // A free 3 × 3 block of squares (no dot on any of its 16 points) for tic-tac-toe.
  const freeBlock = (): [number, number] | null => {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const x0 = Math.max(0, Math.min(size - 4, focus.x + whole(13) - 6));
      const y0 = Math.max(0, Math.min(size - 4, focus.y + whole(13) - 6));
      let free = true;
      for (let dy = 0; dy <= 3 && free; dy += 1) for (let dx = 0; dx <= 3; dx += 1) if (at(game, x0 + dx, y0 + dy) !== '.') { free = false; break; }
      if (free) return [x0, y0];
    }
    return null;
  };

  const options = IDLE_WEIGHTS.filter(([kind]) => (only ? kind === only : true) && (kind !== 'eye' && kind !== 'ghost' ? true : caught.length > 0) && (kind !== 'cell' || live.length > 0));
  let roll = random() * options.reduce((sum, [, weight]) => sum + weight, 0);
  let kind: IdleKind = 'twinkle';
  for (const [name, weight] of options) {
    roll -= weight;
    if (roll < 0) { kind = name; break; }
  }
  if (kind === 'eye' || kind === 'ghost') {
    const [x, y, seat] = pick(caught);
    // Both draw in the caught dot's colour; the eye takes the catcher's seat.
    return kind === 'eye' ? { kind, seat: seat === 0 ? 1 : 0, x, y } : { kind, seat, dots: [[x, y]] };
  }
  if (kind === 'cell') {
    const [x, y, seat] = pick(live);
    // One of the four squares that touch the dot.
    return { kind: 'squares', list: [{ x: clamp(x - whole(2)), y: clamp(y - whole(2)), tone: seat, delay: 0, dur: 1.6, hold: false }], wink: true };
  }
  if (kind === 'ttt') {
    const block = freeBlock();
    if (block) return { kind: 'ttt', x: block[0], y: block[1], first: tone() };
    kind = 'twinkle';
  }
  if (kind === 'hatch') {
    return { kind: 'pencil', squares: Array.from({ length: 3 }, (): [number, number, Seat] => [near(focus.x, 5), near(focus.y, 6), tone()]) };
  }
  if (kind === 'snake') {
    // Crawls from left to right with a turn up or down now and then.
    let x = clamp(focus.x - 7);
    let y = near(focus.y, 4);
    const colour = tone();
    const list: Square[] = [];
    for (let i = 0, climb = 0; i < 24 && x < size - 1; i += 1) {
      list.push({ x, y, tone: i % 7 === 0 ? 2 : colour, delay: i * 0.11, dur: 0.6 });
      if (climb !== 0) { y = clamp(y + Math.sign(climb)); climb -= Math.sign(climb); }
      else if (random() < 0.28) climb = (random() < 0.5 ? -1 : 1) * (1 + whole(2));
      else x += 1;
    }
    return { kind: 'squares', list };
  }
  if (kind === 'wave') {
    const list: Square[] = [];
    const [x0, x1, y0, y1] = [Math.max(0, focus.x - 14), Math.min(size - 1, focus.x + 14), Math.max(0, focus.y - 20), Math.min(size - 1, focus.y + 20)];
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) list.push({ x, y, tone: Math.floor((x + y) / 9) % 2 === 0 ? 0 : 1, delay: (x - x0 + y - y0) * 0.035, dur: 0.55 });
    return { kind: 'squares', list };
  }
  return { kind: 'squares', list: Array.from({ length: 45 }, (_, i): Square => ({ x: near(focus.x, 13), y: near(focus.y, 18), tone: i % 5 === 0 ? 2 : tone(), delay: random() * 2.6, dur: 0.8 })) };
}

const vars = (values: Record<string, string>) => values as CSSProperties;

// A closed outline of four pen curves round (x, y): a slightly uneven circle,
// or (not `round`) the almond of an open eye.
function penShape(x: number, y: number, w: number, h: number, round: boolean) {
  const j = (salt: number) => (noise(x * 3 + salt, y * 5 + salt) - 0.5) * 0.05;
  const p = (px: number, py: number, salt: number) => `${(x + px + j(salt)).toFixed(3)} ${(y + py + j(salt + 9)).toFixed(3)}`;
  const [a, b, c, d] = round ? [1, 0.55, 0.55, 1] : [0.62, 0.72, 0.3, 1];
  return `M${p(-w, 0, 1)}C${p(-w * a, -h * b, 2)} ${p(-w * c, -h * d, 3)} ${p(0, -h, 4)}C${p(w * c, -h * d, 5)} ${p(w * a, -h * b, 6)} ${p(w, 0, 7)}C${p(w * a, h * b, 8)} ${p(w * c, h * d, 10)} ${p(0, h, 11)}C${p(-w * c, h * d, 12)} ${p(-w * a, h * b, 13)} ${p(-w, 0.02, 14)}`;
}

// The caught dot's own circle stretches into an eye, looks about, blinks and
// shrinks back into the circle: one outline all along, only its shape changes.
function Eye({ x, y, seat }: { x: number; y: number; seat: Seat }) {
  const morph = useRef<SVGAnimateElement | null>(null);
  useEffect(() => {
    try { morph.current?.beginElementAt(0.35); } catch { /* stays a circle */ }
  }, []);
  const circle = penShape(x, y, 0.22, 0.22, true);
  const open = penShape(x, y, 0.47, 0.27, false);
  const shut = penShape(x, y, 0.47, 0.035, false);
  return (
    <g className={`pk-dot-${seat === 0 ? 1 : 0}`}>
      <circle className='pk-d-hide pk-d-hide-eye' cx={x} cy={y} r={0.33} />
      <path className='pk-d-eye-line' d={circle}>
        <animate ref={morph} attributeName='d' dur='2.4s' begin='indefinite' calcMode='spline' keyTimes='0;.16;.46;.5;.55;.84;1' keySplines='.3 0 .2 1;0 0 1 1;.4 0 .6 1;.4 0 .6 1;0 0 1 1;.3 0 .2 1' values={[circle, open, open, shut, open, open, circle].join(';')} />
      </path>
      <path className='pk-d-eye-pupil' d={penShape(x, y, 0.085, 0.085, true)} />
    </g>
  );
}

const SKULL_FACE = 'M-.2-.06C-.2-.17-.05-.17-.05-.06C-.05.04-.2.04-.2-.06ZM.05-.06C.05-.17.2-.17.2-.06C.2.04.05.04.05-.06ZM0 .08L-.04.17L.045.16ZM-.06.26V.35M.06.25V.36';
const SKULL_HEAD = 'M-.17.36L-.18.2C-.23.16-.33.1-.33-.06C-.35-.47.35-.47.33-.06C.33.1.23.16.18.2L.17.37L-.2.35';

// `cross`: the seats whose mark is an X.
function draw(fx: Doodle, key: string, cross: readonly [boolean, boolean]): ReactNode {
  if (fx.kind === 'bolt') return (
    <g key={key} className={`pk-d-bolts pk-dot-${fx.seat}`}>
      {fx.lines.map((line, i) => <path key={i} d={line.d} style={vars({ '--delay': `${(line.depth * 0.07).toFixed(2)}s` })} />)}
    </g>
  );
  if (fx.kind === 'eye') return <Eye key={key} x={fx.x} y={fx.y} seat={fx.seat} />;
  if (fx.kind === 'worm') return (
    <g key={key} className={`pk-dot-${fx.seat}`}>
      {fx.dots.map(([x, y], i) => (
        <g key={i}>
          <circle className='pk-d-hide pk-d-hide-worm' cx={x} cy={y} r={0.3} />
          <g className='pk-d-worm' style={vars({ '--delay': `${(i * 0.09).toFixed(2)}s`, '--px': `${(fx.px * 0.34).toFixed(2)}px`, '--py': `${(fx.py * 0.34).toFixed(2)}px` })}>
            {cross[fx.seat] ? <path className='pk-cross' d={sketchCross(x, y, 0.21)} /> : <circle className='pk-d-worm-body' cx={x} cy={y} r={0.3} />}
          </g>
        </g>
      ))}
    </g>
  );
  if (fx.kind === 'star') {
    // A doodled twinkle in the player's own colour: pen strokes out of the
    // middle dot, long ones through the arms and short ones between.
    const strokes = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
      const angle = (k * Math.PI) / 4;
      const from = k % 2 === 0 ? 1.3 : 0.45;
      const to = k % 2 === 0 ? 2.5 : 1.15;
      return sketchLine(fx.x + Math.cos(angle) * from, fx.y + Math.sin(angle) * from, fx.x + Math.cos(angle) * to, fx.y + Math.sin(angle) * to, k + fx.x, 0.06);
    });
    const arms = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([dx, dy], k) => sketchLine(fx.x, fx.y, fx.x + dx, fx.y + dy, k * 7 + fx.y, 0.05)).join('');
    return (
      <g key={key} className={`pk-d-twinkle pk-dot-${fx.seat}`}>
        <path className='pk-d-twinkle-arms' pathLength={1} d={arms} />
        {strokes.map((d, k) => <path key={k} pathLength={1} d={d} style={vars({ '--delay': `${(0.3 + (k % 2) * 0.12).toFixed(2)}s` })} />)}
      </g>
    );
  }
  if (fx.kind === 'grid') return (
    // A heartbeat: one slow pulse outwards, then a smaller one (KO 24.12).
    <g key={key} className={`pk-d-gridwave pk-dot-${fx.seat}`}>
      {fx.rings.map((d, i) => <path key={i} d={d} style={vars({ '--delay': `${(i * 0.09).toFixed(2)}s`, '--peak': `${(1 - i * 0.16).toFixed(2)}` })} />)}
      {fx.rings.slice(0, 3).map((d, i) => <path key={`e${i}`} d={d} style={vars({ '--delay': `${(1.15 + i * 0.09).toFixed(2)}s`, '--peak': `${(0.9 - i * 0.2).toFixed(2)}` })} />)}
    </g>
  );
  if (fx.kind === 'squares') return (
    <g key={key}>
      {fx.list.map((s, i) => <rect key={i} className={`pk-d-sq${fx.wink ? ' pk-d-sq-wink' : s.hold ? ' pk-d-sq-hold' : ''} ${s.tone === 2 ? 'pk-d-white' : `pk-dot-${s.tone}`}`} x={s.x + 0.07} y={s.y + 0.07} width={0.86} height={0.86} rx={0.05} style={vars({ '--delay': `${s.delay.toFixed(2)}s`, '--dur': `${s.dur.toFixed(2)}s` })} />)}
    </g>
  );
  if (fx.kind === 'ttt') {
    // The pencil plays a quick game in an empty corner: X wins the middle column.
    const marks: Array<[number, number, boolean]> = [[1, 1, true], [0, 0, false], [1, 0, true], [2, 2, false], [1, 2, true]];
    const { x: x0, y: y0 } = fx;
    const second = fx.first === 0 ? 1 : 0;
    return (
      <g key={key} className='pk-d-ttt'>
        <path className='pk-d-pen pk-d-white' pathLength={1} d={sketchLine(x0 + 1, y0 - 0.1, x0 + 1, y0 + 3.1, 1, 0.03) + sketchLine(x0 + 2, y0 - 0.1, x0 + 2, y0 + 3.1, 2, 0.03) + sketchLine(x0 - 0.1, y0 + 1, x0 + 3.1, y0 + 1, 3, 0.03) + sketchLine(x0 - 0.1, y0 + 2, x0 + 3.1, y0 + 2, 4, 0.03)} />
        {marks.map(([cx, cy, isX], i) => {
          const [mx, my] = [x0 + cx + 0.5, y0 + cy + 0.5];
          return <path key={i} className={`pk-d-pen pk-dot-${isX ? fx.first : second}`} pathLength={1} style={vars({ '--delay': `${(0.6 + i * 0.45).toFixed(2)}s` })} d={isX ? sketchLine(mx - 0.28, my - 0.28, mx + 0.28, my + 0.28, i, 0.03) + sketchLine(mx + 0.28, my - 0.28, mx - 0.28, my + 0.28, i + 9, 0.03) : penShape(mx, my, 0.27, 0.27, true)} />;
        })}
        <path className={`pk-d-pen pk-d-pen-win pk-dot-${fx.first}`} pathLength={1} style={vars({ '--delay': '2.9s' })} d={sketchLine(x0 + 1.5, y0 - 0.05, x0 + 1.5, y0 + 3.05, 77, 0.04)} />
      </g>
    );
  }
  if (fx.kind === 'pencil') return (
    <g key={key} className='pk-d-hatch'>
      {fx.squares.map(([x, y, seat], n) => (
        <g key={n} className={`pk-dot-${seat}`}>
          {[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map((t, k) => <path key={k} pathLength={1} d={sketchLine(x + Math.max(0, t - 1), y + Math.min(1, t), x + Math.min(1, t), y + Math.max(0, t - 1), k + n * 9, 0.025)} style={vars({ '--delay': `${(n * 0.45 + k * 0.06).toFixed(2)}s` })} />)}
        </g>
      ))}
    </g>
  );
  if (fx.kind === 'chase') return (
    <g key={key} className={`pk-dot-${fx.seat}`}>
      <path className='pk-d-chase' d={fx.d} pathLength={1} />
      <path className='pk-d-chase pk-d-chase-2' d={fx.d} pathLength={1} />
    </g>
  );
  if (fx.kind === 'hatch') {
    const xs = fx.outline.map((point) => point[0]);
    const ys = fx.outline.map((point) => point[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const lines: ReactNode[] = [];
    for (let k = 0, c = x0 - (y1 - y0); c < x1; c += 0.3, k += 1) lines.push(<path key={k} pathLength={1} d={sketchLine(c, y1, c + (y1 - y0), y0, k + x0 * 50, 0.04)} style={vars({ '--delay': `${(0.25 + k * 0.03).toFixed(2)}s` })} />);
    return (
      <g key={key} className={`pk-d-hatch pk-dot-${fx.seat}`}>
        <clipPath id={fx.id}><polygon points={fx.outline.map((point) => point.join(',')).join(' ')} /></clipPath>
        <g clipPath={`url(#${fx.id})`}>{lines}</g>
      </g>
    );
  }
  if (fx.kind === 'ghost') return (
    <g key={key} className={`pk-dot-${fx.seat}`}>
      {fx.dots.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <g className='pk-d-ghost' style={vars({ '--delay': `${(0.25 + i * 0.12).toFixed(2)}s`, '--sway': `${((noise(i, 6) - 0.5) * 0.7).toFixed(2)}px` })}>
            <path className='pk-d-line' d='M-.24.3L-.25-.05C-.26-.42.26-.42.25-.05L.24.3L.12.19L0 .3L-.12.19Z' />
            <path className='pk-d-line pk-d-line-thin' d='M-.1-.1V-.02M.1-.1V-.02' />
          </g>
        </g>
      ))}
    </g>
  );
  if (fx.kind === 'flames') return (
    <g key={key} className={`pk-dot-${fx.seat}`}>
      {fx.dots.map((d, i) => {
        const j = (salt: number) => (noise(d.x * 3 + salt, d.y * 7 + i) - 0.5) * 0.08;
        return (
          <g key={i} transform={`translate(${d.x} ${d.y - 0.12})`}>
            <g className='pk-d-flame' style={vars({ '--delay': `${(0.15 + d.delay).toFixed(2)}s`, '--lean': `${Math.round((noise(i, 5) - 0.5) * 16)}deg` })}>
              <path className='pk-d-line pk-d-flame-out' d={`M${j(1).toFixed(2)} .08C-.3-.02-.2-.3-.1-.42C-.08-.3-.02-.3 ${(0.02 + j(2)).toFixed(2)}-.74C.1-.5.34-.28.02.08Z`} />
              <path className='pk-d-line pk-d-line-thin' d={`M0 .02C-.12-.06-.08-.2 ${j(3).toFixed(2)}-.34C.08-.2.12-.08 0 .02Z`} />
            </g>
          </g>
        );
      })}
    </g>
  );
  if (fx.kind === 'sad' || fx.kind === 'tomb') return (
    <g key={key} className={`pk-dot-${fx.seat}`}>
      {fx.dots.map(([x, y], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <circle className='pk-d-hide pk-d-hide-brief' r={0.33} />
          {fx.kind === 'sad' ? (
            <g className='pk-d-brief' style={vars({ '--delay': `${(0.3 + i * 0.12).toFixed(2)}s` })}>
              <path className='pk-d-line' d={penShape(0, 0, 0.27, 0.27, true)} />
              <path className='pk-d-line pk-d-line-thin' d='M-.1-.09V-.03M.1-.09V-.03M-.11.14Q0 .04.11.13' />
            </g>
          ) : (
            <g className='pk-d-tomb'>
              <path className='pk-d-line' d='M-.24.34L-.23-.08C-.24-.5.24-.5.23-.08L.24.34M-.34.35L.34.34' />
              <path className='pk-d-line pk-d-line-thin' d='M0-.3V.06M-.1-.17H.1' />
            </g>
          )}
        </g>
      ))}
    </g>
  );
  if (fx.kind === 'bats') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y})`}>
      {Array.from({ length: 7 }, (_, i) => {
        const angle = -Math.PI / 2 + (i - 3) * 0.42 + (noise(i, 2) - 0.5) * 0.3;
        const far = 2.6 + noise(i, 3) * 1.6;
        return (
          <g key={i} className='pk-d-bat' style={vars({ '--dx': `${(Math.cos(angle) * far).toFixed(2)}px`, '--dy': `${(Math.sin(angle) * far).toFixed(2)}px`, '--delay': `${(0.35 + i * 0.07).toFixed(2)}s` })}>
            <path className='pk-d-line pk-d-line-thin pk-d-bat-wings' d='M0-.02L-.05-.13L-.09-.04Q-.2-.2-.36-.1Q-.3-.04-.3.06Q-.2-.02-.14.08Q-.07.02 0 .12Q.07.02.14.08Q.2-.02.3.06Q.3-.04.36-.1Q.2-.2.09-.04L.05-.13Z' />
          </g>
        );
      })}
    </g>
  );
  if (fx.kind === 'bomb') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y})`}>
      <g className='pk-d-bomb'>
        <path className='pk-d-bomb-fill pk-d-line' d={penShape(0, 0.08, 0.36, 0.36, true)} />
        <path className='pk-d-line' d='M-.1-.3L-.07-.4L.12-.38L.1-.27' />
        <path className='pk-d-line pk-d-line-thin pk-d-fuse' pathLength={1} d='M.02-.4 C.04-.62.3-.5.34-.72' />
        <path className='pk-d-line pk-d-line-thin pk-d-fuse-spark' d='M.34-.86V-.78M.46-.72H.4M.26-.72H.22M.42-.8L.39-.77M.26-.8L.29-.77' />
      </g>
      <g className='pk-d-bang'>
        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => {
          const angle = (k / 10) * Math.PI * 2 + 0.2;
          const a = k % 2 ? 0.55 : 0.7;
          const b = k % 2 ? 0.95 : 1.4;
          return <path key={k} className='pk-d-line' pathLength={1} d={sketchLine(Math.cos(angle) * a, Math.sin(angle) * a, Math.cos(angle) * b, Math.sin(angle) * b, k, 0.05)} />;
        })}
      </g>
    </g>
  );
  if (fx.kind === 'lock') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y}) scale(1.6)`}>
      <g className='pk-d-lock'>
        <path className='pk-d-line pk-d-lock-bow' d='M-.12-.02L-.12-.16C-.13-.36.13-.36.12-.16L.12-.02' />
        <path className='pk-d-line pk-d-lock-body' d='M-.2-.02L.2-.03L.21.27L-.2.26ZM0 .08V.16' />
      </g>
    </g>
  );
  if (fx.kind === 'crown') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y - 0.5})`}>
      <path className='pk-d-line pk-d-crown' d='M-.3.1L-.35-.2L-.16-.03L0-.3L.15-.03L.35-.21L.3.1ZM-.28.02L.28.01' />
    </g>
  );
  if (fx.kind === 'heart') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y})`}>
      <path className='pk-d-line pk-d-heart' d='M0 .26C-.46-.04-.24-.36-.01-.1 C.22-.37.47-.05 0 .26Z' />
    </g>
  );
  if (fx.kind === 'spider') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y + 0.3})`}>
      <g className='pk-d-spider'>
        <g transform='rotate(90)'>
          <path className='pk-d-line pk-d-line-thin pk-d-legs' d='M-.13-.08L-.3-.2L-.4-.06M-.14.06L-.3.14L-.34.3M.15-.01L.34-.02L.42.12M.1.12L.2.26L.18.4' />
          <path className='pk-d-line pk-d-line-thin pk-d-legs pk-d-legs-b' d='M-.15-.01L-.34-.02L-.42.12M-.1.12L-.2.26L-.18.4M.13-.08L.3-.2L.4-.06M.14.06L.3.14L.34.3' />
          <path className='pk-d-line pk-d-spider-body' d={penShape(0, 0, 0.15, 0.17, true)} />
          <path className='pk-d-line pk-d-spider-body' d={penShape(0, 0.24, 0.1, 0.1, true)} />
        </g>
      </g>
    </g>
  );
  if (fx.kind === 'ufo') return (
    <g key={key} className={`pk-dot-${fx.seat}`} transform={`translate(${fx.x} ${fx.y})`}>
      <circle className='pk-d-hide pk-d-hide-ufo' r={0.33} />
      <path className={`pk-d-line pk-d-ufo-dot pk-dot-${fx.seat === 0 ? 1 : 0}`} d={penShape(0, 0, 0.22, 0.22, true)} />
      <g className='pk-d-ufo'>
        <path className='pk-d-line pk-d-line-thin pk-d-ufo-beam' d='M-.2-1.2L-.5.3M.2-1.2L.5.3' />
        <path className='pk-d-line pk-d-ufo-hull' d='M-.62-1.32C-.6-1.5.6-1.5.62-1.32C.6-1.14-.6-1.14-.62-1.32ZM-.28-1.44C-.26-1.78.26-1.78.28-1.44' />
        <path className='pk-d-line pk-d-line-thin' d='M-.34-1.3H-.3M-.02-1.27H.02M.3-1.3H.34' />
      </g>
    </g>
  );
  if (fx.kind === 'zzz') return (
    // Only moved and grown, never turned: a turned SVG letter flew across the
    // screen on an iPhone (KO 24.12).
    <g key={key} className={`pk-dot-${fx.seat}`}>
      {[0, 1, 2].map((k) => <text key={k} className='pk-d-zzz' x={fx.x + 0.12} y={fx.y - 0.12} style={vars({ '--delay': `${(k * 1.1).toFixed(2)}s`, '--dx': `${(0.75 + k * 0.12).toFixed(2)}px` })}>z</text>)}
    </g>
  );
  if (fx.kind !== 'win') return null;
  return (
    <g key={key} className={`pk-dot-${fx.seat}`}>
      {fx.dots.map((d, i) => <circle key={i} className='pk-d-win-dot' cx={d.x} cy={d.y} r={0.3} style={vars({ '--delay': `${d.delay.toFixed(2)}s` })} />)}
    </g>
  );
}

// What stays on the paper, read off the position alone: a quarter of the
// skulls, the flag over an area, the big skull in a catch of ten or more.
// `liveMove` is the move whose doodles are playing now (they draw themselves
// in); every other is simply there.
export function paperDoodles(game: GameView, liveMove: number | null): ReactNode[] {
  const { size } = game;
  const nodes: ReactNode[] = [];
  // Per move: all its caught dots and its first one decide the doodle.
  const moves = new Map<number, { dots: number; cell: number; largest: number }>();
  game.captures.forEach((capture, index) => {
    if (capture.dots.length === 0 || capture.outline.length === 0) return;
    const entry = moves.get(capture.move);
    if (!entry) moves.set(capture.move, { dots: capture.dots.length, cell: capture.dots[0], largest: index });
    else {
      entry.dots += capture.dots.length;
      if (capture.dots.length > game.captures[entry.largest].dots.length) entry.largest = index;
    }
  });
  game.captures.forEach((capture, index) => {
    const entry = moves.get(capture.move);
    if (!entry || capture.dots.length === 0 || capture.outline.length === 0) return;
    const kind = catchDoodle(entry.dots, capture.move, entry.cell);
    const isNew = capture.move === liveMove;
    const tag = `${index}${isNew ? `-${liveMove}` : ''}`;
    const victim = capture.by === 0 ? 1 : 0;
    if (kind === 'flag' && entry.largest === index) {
      const [fx, fy] = capture.outline.reduce((best, point) => (point[1] < best[1] ? point : best));
      // The flag flies over the crossing above the ring; a dot placed there takes it down.
      const over = at(game, fx, fy - 1);
      if (over !== 'a' && over !== 'b' && over !== 'A' && over !== 'B') nodes.push(
        <g key={`f${tag}`} className={`pk-d-flag pk-dot-${capture.by}${isNew ? ' pk-d-flag-new' : ''}`} transform={`translate(${fx} ${fy})`}>
          <path className='pk-d-flag-pole' pathLength={1} d='M0-.15L.02-1.25' />
          <path className='pk-d-flag-cloth' d='M.02-1.25L.62-1.06L.03-.82Z' />
        </g>
      );
    }
    if (kind === 'bigskull' && entry.largest === index) {
      const xs = capture.outline.map((point) => point[0]);
      const ys = capture.outline.map((point) => point[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      nodes.push(
        <g key={`b${tag}`} className={`pk-dot-${victim}`} transform={`translate(${(x0 + x1) / 2} ${(y0 + y1) / 2}) scale(${Math.max(1.1, Math.min(x1 - x0, y1 - y0) * 0.42).toFixed(2)})`}>
          <g className={`pk-d-bigskull${isNew ? ' pk-d-bigskull-new' : ''}`}>
            <path className='pk-d-big-line' pathLength={1} d='M-.82-.62L.8.66M.82-.62L-.8.66' />
            <path className='pk-d-big-fill' d={`${SKULL_HEAD}Z`} />
            <path className='pk-d-big-line' pathLength={1} d={SKULL_HEAD} />
            <path className='pk-d-big-line pk-d-big-face' pathLength={1} d={SKULL_FACE} />
          </g>
        </g>
      );
    }
    if (kind === 'skull') {
      capture.dots.forEach((cell, order) => {
        const stays = skullStays(cell);
        if (!stays && !isNew) return;
        nodes.push(
          <g key={`s${cell}${isNew ? `-${liveMove}` : ''}`} className={`pk-dot-${victim}`} transform={`translate(${cell % size} ${Math.floor(cell / size)})`}>
            <circle className={`pk-d-hide${stays ? '' : ' pk-d-skull-leaves'}`} r={0.33} />
            <g className={`pk-d-skull${isNew ? ' pk-d-skull-new' : ''}${stays ? '' : ' pk-d-skull-leaves'}`} style={vars({ '--delay': `${(0.3 + (isNew ? order : 0) * 0.1).toFixed(2)}s`, '--tilt': `${Math.round((noise(cell, 3) - 0.5) * 24)}deg` })}>
              <path className='pk-d-line' pathLength={1} d={`M${(-0.17 + (noise(cell, 7) - 0.5) * 0.05).toFixed(3)} .36L-.18.2C-.23.16-.33.1-.33-.06C-.35-.47.35-.47.33-.06C.33.1.23.16.18.2L${(0.17 + (noise(cell, 8) - 0.5) * 0.05).toFixed(3)} .37L-.2.35`} />
              <path className='pk-d-line pk-d-line-thin' d={SKULL_FACE} />
            </g>
          </g>
        );
      });
    }
  });
  return nodes;
}

type Live = { key: string; move: number | null; list: Doodle[] };
const NOTHING: Live = { key: '', move: null, list: [] };

// The doodles of the game on screen: `overlay` goes over the board's dots,
// `won` is the seat whose win is being celebrated right now (or null). The
// first position seen (a reload, an opened game) draws only what stays on the
// paper, and a sleeping opponent.
export function useDoodles(game: GameView | null): { overlay: ReactNode; won: Seat | null } {
  const seen = useRef<{ id: string; snapshot: Snapshot; running: boolean } | null>(null);
  // The move after which the last decoration played.
  const decorAt = useRef(-99);
  const [live, setLive] = useState<Live>(NOTHING);
  const [won, setWon] = useState<Seat | null>(null);

  useEffect(() => {
    if (!game) return;
    const before = seen.current;
    seen.current = { id: game.id, snapshot: { cells: game.cells, size: game.size, scores: game.scores, moveCount: game.moveCount }, running: game.status === 'running' };
    if (!before || before.id !== game.id) {
      const waited = game.lastMoveAt ? Date.now() - new Date(game.lastMoveAt).getTime() : 0;
      const sleeper = game.status === 'running' && game.kind === 'family' && game.mySeat !== null && !game.myTurn && waited >= SLEEP_AFTER_MS ? sleepingDot(game) : null;
      setLive(sleeper ? { key: `z-${game.id}`, move: null, list: [sleeper] } : NOTHING);
      setWon(null);
      decorAt.current = -99;
      return;
    }
    const list: Doodle[] = [];
    const moved = game.moveCount === before.snapshot.moveCount + 1 && game.lastDot !== null;
    if (moved && game.lastDot) {
      const found = detectDoodles(before.snapshot, game, { decor: game.moveCount - decorAt.current >= DECOR_COOLDOWN_MOVES });
      if (found.length > 0) decorAt.current = game.moveCount;
      list.push(...found);
    }
    const justWon = before.running && game.status === 'finished' ? game.winnerSeat : null;
    if (justWon !== null) list.push(winDoodle(game, justWon));
    if (justWon !== null) setWon(justWon);
    // Also after a jump of several moves or a draw: old doodles go away.
    if (game.moveCount !== before.snapshot.moveCount || (before.running && game.status === 'finished')) setLive({ key: `${game.moveCount}-${game.status}`, move: moved ? game.moveCount : null, list });
  }, [game]);

  // Idle doodles: a timer with a random wait, only while the page is in front.
  const latest = useRef(game);
  useEffect(() => { latest.current = game; }, [game]);
  const [idle, setIdle] = useState<{ key: number; fx: Doodle | null }>({ key: 0, fx: null });
  const gameId = game?.id ?? null;
  // Every move starts the quiet time again.
  const moveCount = game?.moveCount ?? 0;
  useEffect(() => {
    if (gameId === null) return;
    let timer = 0;
    const wait = ([from, to]: readonly [number, number]) => from + Math.random() * (to - from);
    const stir = () => {
      const current = latest.current;
      if (current && document.visibilityState === 'visible' && current.moveCount - decorAt.current >= DECOR_COOLDOWN_MOVES) {
        decorAt.current = current.moveCount;
        const fx = idleDoodle(current);
        setIdle((before) => ({ key: before.key + 1, fx }));
      }
      timer = window.setTimeout(stir, wait(IDLE_EVERY_MS));
    };
    if (Math.random() < IDLE_TURN_CHANCE) timer = window.setTimeout(stir, wait(IDLE_FIRST_MS));
    return () => window.clearTimeout(timer);
  }, [gameId, moveCount]);

  const liveMove = game && live.move === game.moveCount ? live.move : null;
  // The captures change only with a move (a poll brings a new array each time).
  const captureCount = game?.captures.length ?? 0;
  const paper = useMemo(
    () => (game ? paperDoodles(game, liveMove) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [game?.id, game?.cells, captureCount, liveMove]
  );
  const cross0 = game?.marks[0] === 'cross';
  const cross1 = game?.marks[1] === 'cross';
  const overlay = useMemo(() => (
    <g className='pk-doodles' aria-hidden='true'>
      <g className='pk-d-paper'>{paper}</g>
      <g key={live.key} className='pk-d-live'>{live.list.map((fx, index) => draw(fx, `${live.key}-${index}`, [cross0, cross1]))}</g>
      {idle.fx && <g key={`idle-${idle.key}`} className='pk-d-live pk-d-idle'>{draw(idle.fx, `idle-${idle.key}`, [cross0, cross1])}</g>}
    </g>
  ), [paper, live, idle, cross0, cross1]);
  return { overlay, won };
}

const CONFETTI_FILLS = ['pk-fx-own', 'pk-fx-gold', 'pk-fx-white'] as const;

// Confetti over the whole screen for the winner. Only at the end of a game:
// the biggest catch has fireworks instead (KO 24.12).
export function WinOverlay({ seat }: { seat: Seat | null }) {
  if (seat === null) return null;
  return (
    <div className={`pk-fx-overlay pk-score-${seat}`} aria-hidden='true'>
      {Array.from({ length: 64 }, (_, piece) => (
        <i
          key={piece}
          className={`pk-confetti ${CONFETTI_FILLS[piece % 3]}`}
          style={vars({
            left: `${(noise(piece, 1) * 100).toFixed(1)}%`,
            '--delay': `${(noise(piece, 2) * 1.2).toFixed(2)}s`,
            '--fall': `${(1.8 + noise(piece, 3) * 1.6).toFixed(2)}s`,
            '--sway': `${Math.round((noise(piece, 4) - 0.5) * 120)}px`,
            '--turn': `${Math.round(360 + noise(piece, 5) * 720)}deg`
          })}
        />
      ))}
    </div>
  );
}
