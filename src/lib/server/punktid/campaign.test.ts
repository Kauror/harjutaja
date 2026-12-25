import { beforeEach, describe, expect, it } from 'vitest';
import db from '@/lib/db';
import { applyMove, capturedOnBoard, newPosition, PUNKTID_SIZE, PunktidRuleError, replay, type PunktidMove, type PunktidPosition, type RecordedMove, type Seat } from '@/lib/punktid/engine';
import type { GameView, PunktidPlayer } from '@/lib/punktid/api';
import { gameStats } from '@/lib/punktid/stats';
import { makeMove, PunktidApiError, readGame, startGame } from '@/lib/server/punktid/games';

// The pre-release test campaign (KO 19.12): 50 whole games through the real
// server rules and database, 25 endless games played until the board is full
// and 25 first-to-N games. Two bots play with a mix of random, adversarial
// and scripted moves (rings, traps, edge play, nested rings, illegal tries),
// and every move is checked against an independent copy of the engine.
// The everyday suite plays 1 endless and 3 first-to-N; PUNKTID_CAMPAIGN=25
// plays the full campaign (about 3 min at 60 × 60):
// npx vitest run src/lib/server/punktid/campaign.test.ts

const GAMES = Number(process.env.PUNKTID_CAMPAIGN ?? 3);
// A full 60 × 60 board is about 3,300 moves (KO 20.12): the everyday suite
// plays one endless game, the campaign as many as asked.
const ENDLESS = Number(process.env.PUNKTID_CAMPAIGN ?? 1);
const SIZE = PUNKTID_SIZE;
let counter = 0;
const aid = () => `campaign-${++counter}`;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Tally = { games: number; moves: number; captures: number; captured: number; traps: number; illegalTried: number; passes: number; reasons: Record<string, number>; nested: number; targets: number[] };

const at = (position: PunktidPosition, x: number, y: number) => (x < 0 || y < 0 || x >= SIZE || y >= SIZE ? '#' : position.cells[y * SIZE + x]);
const free = (position: PunktidPosition, x: number, y: number) => at(position, x, y) === '.';
const DIAMOND: Array<[number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];

// Picks a move for `seat`: often an adversarial one, else random.
function choose(position: PunktidPosition, seat: Seat, random: () => number): { move: PunktidMove; kind: string } {
  const mine = seat === 0 ? 'a' : 'b';
  const theirs = seat === 0 ? 'b' : 'a';
  const freeCells: number[] = [];
  for (let i = 0; i < position.cells.length; i += 1) if (position.cells[i] === '.') freeCells.push(i);
  const pick = (cells: number[]) => {
    const cell = cells[Math.floor(random() * cells.length)];
    return { kind: 'dot' as const, x: cell % SIZE, y: Math.floor(cell / SIZE) };
  };
  const roll = random();
  // A trap entry: a free point boxed in by the opponent's four dots.
  if (roll < 0.15) {
    const holes = freeCells.filter((cell) => DIAMOND.every(([dx, dy]) => at(position, (cell % SIZE) + dx, Math.floor(cell / SIZE) + dy) === theirs));
    if (holes.length > 0) return { move: pick(holes), kind: 'trap' };
  }
  // Ringing: a free point next to an opponent dot that already has one of
  // ours beside it, so diamonds get closed.
  if (roll < 0.6 && position.lastDot) {
    const targets: number[] = [];
    const cx = position.lastDot.x;
    const cy = position.lastDot.y;
    for (let y = Math.max(0, cy - 4); y <= Math.min(SIZE - 1, cy + 4); y += 1) {
      for (let x = Math.max(0, cx - 4); x <= Math.min(SIZE - 1, cx + 4); x += 1) {
        if (at(position, x, y) !== theirs) continue;
        const around = DIAMOND.map(([dx, dy]) => [x + dx, y + dy] as const);
        const ours = around.filter(([px, py]) => at(position, px, py) === mine).length;
        for (const [px, py] of around) if (free(position, px, py) && (ours > 0 || random() < 0.5)) targets.push(py * SIZE + px);
      }
    }
    if (targets.length > 0) return { move: pick(targets), kind: 'ring' };
  }
  // Edge play.
  if (roll < 0.7) {
    const edge = freeCells.filter((cell) => cell % SIZE === 0 || cell % SIZE === SIZE - 1 || cell < SIZE || cell >= SIZE * (SIZE - 1));
    if (edge.length > 0) return { move: pick(edge), kind: 'edge' };
  }
  return { move: pick(freeCells), kind: 'random' };
}

// An illegal move the server must refuse: a taken point, a point inside a
// captured area, or a point off the board.
function illegal(position: PunktidPosition, random: () => number): PunktidMove {
  const taken: number[] = [];
  for (let i = 0; i < position.cells.length; i += 1) if (position.cells[i] !== '.') taken.push(i);
  if (taken.length > 0 && random() < 0.7) {
    const cell = taken[Math.floor(random() * taken.length)];
    return { kind: 'dot', x: cell % SIZE, y: Math.floor(cell / SIZE) };
  }
  return { kind: 'dot', x: random() < 0.5 ? -1 : SIZE, y: Math.floor(random() * SIZE) };
}

// Nested rings: seat 1 rings a seat-0 dot, seat 0 rings all of that from
// further out. Moves alternate starting with seat 0.
function nestedScript(cx: number, cy: number): Array<[number, number] | 'far'> {
  const outer: Array<[number, number]> = [];
  for (let dy = -3; dy <= 3; dy += 1) for (let dx = -3; dx <= 3; dx += 1) if (Math.abs(dx) + Math.abs(dy) === 3) outer.push([cx + dx, cy + dy]);
  const inner = DIAMOND.map(([dx, dy]) => [cx + dx, cy + dy] as [number, number]);
  const script: Array<[number, number] | 'far'> = [[cx, cy]];
  for (let i = 0; i < outer.length; i += 1) {
    script.push(i < inner.length ? inner[i] : 'far');
    script.push(outer[i]);
  }
  return script;
}

function check(view: GameView, local: PunktidPosition, target: number | null) {
  expect(view.cells).toBe(local.cells);
  expect(view.scores).toEqual(local.scores);
  expect(view.moveCount).toBe(local.moveCount);
  // Score equals the captured dots on the board.
  expect(view.scores).toEqual(capturedOnBoard(local));
  // The game ends exactly when it should.
  const reached = target !== null && (view.scores[0] >= target || view.scores[1] >= target);
  const full = !view.cells.includes('.');
  if (view.status === 'finished') {
    expect(view.endReason === 'surrender' || view.endReason === 'passes' || reached || full).toBe(true);
    if (view.endReason === 'target') expect(reached).toBe(true);
    if (view.endReason === 'full') expect(full).toBe(true);
  } else {
    expect(reached || full).toBe(false);
  }
}

function playGame(index: number, target: number | null, tally: Tally) {
  const random = rng(1000 + index * 7919 + (target ?? 0));
  const players: [PunktidPlayer, PunktidPlayer] = index % 2 === 0 ? ['kaspar', 'janne'] : ['henrik', 'eneli'];
  // The challenger's opponent moves first: seat 0 is players[0].
  let view = startGame(players[1], { opponent: players[0], mode: target === null ? 'endless' : 'target', target, actionId: aid() });
  expect(view.players).toEqual(players);
  const rules = { size: SIZE, target };
  let local = newPosition(SIZE);
  const log: RecordedMove[] = [];
  const script = index % 5 === 0 ? nestedScript(10 + (index % 3) * 8, 12) : [];
  let scriptAt = 0;
  let nestedDone = script.length === 0;

  const send = (seat: Seat, move: PunktidMove) => {
    // The independent engine copy decides whether the move is legal.
    let expected: PunktidPosition | null = null;
    let outcomeCaptured = 0;
    try {
      const outcome = applyMove(local, seat, move, rules);
      expected = outcome.position;
      outcomeCaptured = outcome.captured;
    } catch (error) {
      expect(error).toBeInstanceOf(PunktidRuleError);
    }
    try {
      view = makeMove(players[seat], view.id, { move, moveCount: view.moveCount, actionId: aid() });
    } catch (error) {
      if (!(error instanceof PunktidApiError)) throw error;
      // Refused by the server: it must be a rule refusal of an illegal move.
      expect(error.code).toBe('rule');
      expect(expected).toBeNull();
      return false;
    }
    // Accepted by the server: it must have been legal.
    expect(expected).not.toBeNull();
    local = expected!;
    log.push({ seat, move });
    tally.moves += 1;
    if (outcomeCaptured > 0) {
      tally.captures += 1;
      tally.captured += outcomeCaptured;
    }
    check(view, local, target);
    return true;
  };

  let guard = 0;
  while (view.status === 'running') {
    guard += 1;
    if (guard > SIZE * SIZE * 3) throw new Error(`game ${index} did not end`);
    const seat = view.turn;
    // Someone moving out of turn is refused.
    if (random() < 0.01) {
      expect(() => makeMove(players[seat === 0 ? 1 : 0], view.id, { move: { kind: 'dot', x: 0, y: 0 }, moveCount: view.moveCount, actionId: aid() })).toThrow(PunktidApiError);
    }
    if (!nestedDone) {
      const step = script[scriptAt];
      scriptAt += 1;
      if (scriptAt >= script.length) nestedDone = true;
      const move: PunktidMove = step === 'far'
        ? (() => { for (;;) { const x = 30 + Math.floor(random() * 14); const y = 30 + Math.floor(random() * 14); if (free(local, x, y)) return { kind: 'dot' as const, x, y }; } })()
        : { kind: 'dot', x: step[0], y: step[1] };
      expect(send(seat, move)).toBe(true);
      if (nestedDone) {
        // Seat 1 caught the centre dot, then seat 0 caught seat 1's ring.
        expect(view.scores[1]).toBeGreaterThanOrEqual(1);
        expect(view.scores[0]).toBeGreaterThanOrEqual(4);
        tally.nested += 1;
      }
      continue;
    }
    if (random() < 0.03) {
      tally.illegalTried += 1;
      expect(send(seat, illegal(local, random))).toBe(false);
      continue;
    }
    // A lone pass now and then (never two in a row, so endless games run to a full board).
    if (local.passesInRow === 0 && random() < 0.01) {
      tally.passes += 1;
      expect(send(seat, { kind: 'pass' })).toBe(true);
      continue;
    }
    const { move, kind } = choose(local, seat, random);
    const before = view.scores[seat];
    expect(send(seat, move)).toBe(true);
    if (kind === 'trap' && view.scores[seat === 0 ? 1 : 0] > 0 && view.scores[seat] === before) tally.traps += 1;
  }

  // The move log replays to exactly the stored game, and the server's own
  // replay (cache dropped) agrees.
  const replayed = replay(log, rules);
  expect(replayed.cells).toBe(view.cells);
  expect(replayed.scores).toEqual(view.scores);
  db.prepare("UPDATE punktid_games SET positionJson = '{}' WHERE id = ?").run(view.id);
  const fromLog = readGame(players[0], view.id);
  if (!('game' in fromLog)) throw new Error('no game');
  expect(fromLog.game.cells).toBe(view.cells);
  expect(fromLog.game.captures).toEqual(view.captures);

  // The end screen's numbers add up.
  const stats = gameStats(view.cells, view.scores, view.startedAt, view.finishedAt);
  const dotsOnBoard = [...view.cells].filter((char) => 'aAbB'.includes(char)).length;
  expect(stats.dots[0] + stats.dots[1]).toBe(stats.totalDots);
  expect(stats.totalDots).toBe(dotsOnBoard);
  expect(stats.totalDots).toBe(log.filter((entry) => entry.move.kind === 'dot').length);
  expect(stats.filledPercent).toBe(Math.round((dotsOnBoard / (SIZE * SIZE)) * 1000) / 10);
  expect(stats.captured).toBe(view.scores[0] + view.scores[1]);
  expect(stats.durationMs).not.toBeNull();
  if (target === null) expect(view.endReason).toBe('full');

  tally.games += 1;
  tally.reasons[view.endReason ?? 'none'] = (tally.reasons[view.endReason ?? 'none'] ?? 0) + 1;
}

const newTally = (): Tally => ({ games: 0, moves: 0, captures: 0, captured: 0, traps: 0, illegalTried: 0, passes: 0, reasons: {}, nested: 0, targets: [] });

beforeEach(() => {
  db.exec('DELETE FROM punktid_moves; DELETE FROM punktid_games; DELETE FROM punktid_players;');
});

describe('Punktid test campaign', () => {
  it(`plays ${ENDLESS} endless games to a full board`, () => {
    const tally = newTally();
    for (let i = 0; i < ENDLESS; i += 1) playGame(i, null, tally);
    expect(tally.games).toBe(ENDLESS);
    expect(tally.reasons.full).toBe(ENDLESS);
    console.log('[punktid campaign] endless', JSON.stringify(tally));
  }, 1_800_000);

  it(`plays ${GAMES} first-to-N games`, () => {
    const tally = newTally();
    const goals = [10, 20, 30, 15, 25, 5, 40, 12];
    for (let i = 0; i < GAMES; i += 1) {
      const goal = goals[i % goals.length];
      tally.targets.push(goal);
      playGame(100 + i, goal, tally);
    }
    expect(tally.games).toBe(GAMES);
    console.log('[punktid campaign] first-to-N', JSON.stringify(tally));
  }, 1_800_000);
});
