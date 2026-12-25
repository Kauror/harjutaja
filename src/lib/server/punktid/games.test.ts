import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import db from '@/lib/db';
import { replay, type RecordedMove } from '@/lib/punktid/engine';
import { migration as boardTo60 } from '@/lib/migrations/32_punktid_board_60';
import type { GameView } from '@/lib/punktid/api';
import { dashboard, deleteLocalGame, endGame, makeMove, startLocalGame, positionOf, PunktidApiError, readGame, setColor, setMark, setPunktidOpenForChildren, startGame, waitingCounts } from '@/lib/server/punktid/games';
import { childPunktidHandlers, punktidChildrenOpenHandlers, punktidHandlers, punktidWaitingHandlers } from '@/lib/server/punktid/http';

vi.mock('@/lib/parentAuth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/parentAuth')>()),
  hasParentSession: async () => true
}));

// Which child the device is bound to in the child-route tests (null: any).
let boundTo: 'kaspar' | 'janne' | null = null;
vi.mock('@/lib/server/deviceAccess', () => ({
  deviceDecision: async (_req: unknown, learner: string) => (
    boundTo === null || boundTo === learner ? { ok: true } : { ok: false, code: 'device_bound', message: 'See seade on teise lapse oma.' }
  )
}));

let counter = 0;
const aid = () => `punktid-${++counter}-xx`;

function code(work: () => unknown) {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(PunktidApiError);
    return (error as PunktidApiError).code;
  }
  throw new Error('expected an error');
}

function dotAt(game: GameView, player: 'kaspar' | 'janne' | 'henrik' | 'eneli', x: number, y: number) {
  return makeMove(player, game.id, { move: { kind: 'dot', x, y }, moveCount: game.moveCount, actionId: aid() });
}

beforeEach(() => {
  boundTo = null;
  db.exec("DELETE FROM punktid_moves; DELETE FROM punktid_games; DELETE FROM punktid_players; DELETE FROM parent_settings WHERE key = 'punktid_children_open';");
});

describe('Punktid server', () => {
  it('starts a game at once with the challenged player moving first', () => {
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    expect(game.players).toEqual(['kaspar', 'henrik']);
    expect(game.turn).toBe(0);
    expect(game.mySeat).toBe(1);
    expect(game.myTurn).toBe(false);
    expect(game.size).toBe(60);
    expect(game.cells).toBe('.'.repeat(60 * 60));
    expect(game.colors).toEqual(['blue', 'green']);
  });

  it('allows one running game per pair, whoever challenges', () => {
    startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    expect(code(() => startGame('kaspar', { opponent: 'henrik', mode: 'endless', target: null, actionId: aid() }))).toBe('pair_busy');
    // Other pairs are free.
    startGame('henrik', { opponent: 'janne', mode: 'target', target: 10, actionId: aid() });
    startGame('kaspar', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() });
    expect(dashboard('henrik').challengeable).toEqual(['eneli']);
  });

  it('the database itself refuses a second running game for a pair', () => {
    startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    const insert = () => db.prepare(`
      INSERT INTO punktid_games (id, kind, player0, player1, challenger, pairKey, size, mode, status, turn, positionJson, startActionId, startedAt)
      VALUES ('pk_x', 'family', 'henrik', 'kaspar', 'kaspar', 'henrik:kaspar', 45, 'endless', 'running', 0, '{}', 'manual-x', '2026-12-19')
    `).run();
    expect(insert).toThrow(/UNIQUE/);
  });

  it('replays a start with the same action id instead of starting twice', () => {
    const actionId = aid();
    const first = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId });
    const again = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId });
    expect(again.id).toBe(first.id);
  });

  it('validates the opponent and the target', () => {
    expect(code(() => startGame('henrik', { opponent: 'henrik', mode: 'endless', target: null, actionId: aid() }))).toBe('invalid_request');
    expect(code(() => startGame('henrik', { opponent: 'mari', mode: 'endless', target: null, actionId: aid() }))).toBe('invalid_request');
    expect(code(() => startGame('henrik', { opponent: 'kaspar', mode: 'target', target: 0, actionId: aid() }))).toBe('invalid_request');
    expect(code(() => startGame('henrik', { opponent: 'kaspar', mode: 'target', target: 2.5, actionId: aid() }))).toBe('invalid_request');
    expect(startGame('henrik', { opponent: 'kaspar', mode: 'target', target: '7', actionId: aid() }).target).toBe(7);
  });

  it('plays a game between two simulated players: turns, seats, stale counters and resent moves', () => {
    let game = startGame('henrik', { opponent: 'kaspar', mode: 'target', target: 1, actionId: aid() });
    // Not your turn, not your game.
    expect(code(() => dotAt(game, 'henrik', 5, 5))).toBe('rule');
    expect(code(() => dotAt(game, 'janne', 5, 5))).toBe('forbidden');

    // Kaspar (seat 0) builds a diamond round Henrik's dot at (10,10).
    const kaspar: Array<[number, number]> = [[10, 9], [9, 10], [10, 11], [11, 10]];
    const henrik: Array<[number, number]> = [[10, 10], [30, 30], [31, 31]];
    for (let i = 0; i < kaspar.length; i += 1) {
      game = dotAt(game, 'kaspar', ...kaspar[i]);
      if (i < henrik.length && !game.endReason) game = dotAt(game, 'henrik', ...henrik[i]);
    }
    expect(game.status).toBe('finished');
    expect(game.endReason).toBe('target');
    expect(game.winnerSeat).toBe(0);
    expect(game.scores).toEqual([1, 0]);
    expect(game.captures).toHaveLength(1);

    // The move log replays to the stored position.
    const moves = db.prepare('SELECT seat, kind, x, y FROM punktid_moves WHERE gameId = ? ORDER BY moveNo').all(game.id) as Array<{ seat: 0 | 1; kind: 'dot'; x: number; y: number }>;
    const recorded: RecordedMove[] = moves.map((row) => ({ seat: row.seat, move: { kind: 'dot', x: row.x, y: row.y } }));
    const replayed = replay(recorded, { size: game.size, target: 1 });
    expect(replayed.cells).toBe(game.cells);
    expect(replayed.scores).toEqual(game.scores);
    // A finished game carries its dots for the replay; a running one does not.
    expect(game.moves).toEqual(recorded.map(({ seat, move }) => (move.kind === 'dot' ? [seat, move.x, move.y] : [])));
    expect(startGame('eneli', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() }).moves).toBeUndefined();
    expect(code(() => dotAt(game, 'henrik', 0, 0))).toBe('rule');
  });

  it('refuses a stale move counter and applies a resent move once', () => {
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    const actionId = aid();
    const moved = makeMove('kaspar', game.id, { move: { kind: 'dot', x: 1, y: 1 }, moveCount: 0, actionId });
    expect(moved.moveCount).toBe(1);
    // The same move again (the answer was lost): no second dot.
    const again = makeMove('kaspar', game.id, { move: { kind: 'dot', x: 1, y: 1 }, moveCount: 0, actionId });
    expect(again.moveCount).toBe(1);
    // A different move made against the old counter is stale.
    try {
      makeMove('henrik', game.id, { move: { kind: 'dot', x: 2, y: 2 }, moveCount: 0, actionId: aid() });
      throw new Error('expected stale');
    } catch (error) {
      expect((error as PunktidApiError).code).toBe('stale');
      expect((error as PunktidApiError).game?.moveCount).toBe(1);
    }
  });

  it('ends by two passes and by surrender, and frees the pair', () => {
    let game = startGame('eneli', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() });
    game = makeMove('janne', game.id, { move: { kind: 'pass' }, moveCount: 0, actionId: aid() });
    game = makeMove('eneli', game.id, { move: { kind: 'pass' }, moveCount: 1, actionId: aid() });
    expect(game.status).toBe('finished');
    expect(game.endReason).toBe('passes');
    expect(game.winnerSeat).toBeNull();

    game = startGame('janne', { opponent: 'eneli', mode: 'endless', target: null, actionId: aid() });
    game = dotAt(game, 'eneli', 3, 3);
    // Surrender on the opponent's turn.
    game = makeMove('eneli', game.id, { move: { kind: 'surrender' }, moveCount: 1, actionId: aid() });
    expect(game.endReason).toBe('surrender');
    expect(game.winnerSeat).toBe(1);
  });

  it('reads "nothing new" when the caller is current, and rebuilds a broken cache from the moves', () => {
    let game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    game = dotAt(game, 'kaspar', 4, 4);
    expect(readGame('henrik', game.id, (readGame('henrik', game.id) as { game: GameView }).game.rev)).toMatchObject({ unchanged: true });
    db.prepare("UPDATE punktid_games SET positionJson = 'broken' WHERE id = ?").run(game.id);
    const read = readGame('henrik', game.id, 'old');
    expect('game' in read && read.game.cells).toBe(game.cells);
    const row = db.prepare('SELECT * FROM punktid_games WHERE id = ?').get(game.id) as Parameters<typeof positionOf>[0];
    expect(positionOf(row).lastDot).toEqual({ x: 4, y: 4, seat: 0 });
  });

  it('gives the front page the board of each running game', () => {
    const { id } = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    makeMove('kaspar', id, { move: { kind: 'dot', x: 3, y: 2 }, moveCount: 0, actionId: aid() });
    const [running] = dashboard('henrik').running;
    expect(running.board.cells).toHaveLength(running.board.size ** 2);
    expect(running.board.cells[2 * running.board.size + 3]).toBe('a');
    expect(running.board.captures).toEqual([]);
  });

  it('builds the scoreboard from finished games', () => {
    const play = (challenger: 'henrik' | 'kaspar', opponent: 'henrik' | 'kaspar' | 'janne', surrender: 'henrik' | 'kaspar' | 'janne') => {
      const game = startGame(challenger, { opponent, mode: 'endless', target: null, actionId: aid() });
      makeMove(surrender, game.id, { move: { kind: 'surrender' }, moveCount: 0, actionId: aid() });
    };
    play('henrik', 'kaspar', 'kaspar');
    play('kaspar', 'henrik', 'kaspar');
    play('henrik', 'janne', 'henrik');
    const board = dashboard('henrik');
    const line = (player: string) => board.scoreboard.players.find((row) => row.player === player)!.line;
    expect(line('henrik')).toEqual({ played: 3, wins: 2, losses: 1, draws: 0, captured: 0, biggestWin: 0 });
    expect(line('janne')).toMatchObject({ played: 1, wins: 1 });
    const pair = board.scoreboard.pairs.find((item) => item.pair.join(':') === 'henrik:kaspar')!;
    expect(pair.lines[0]).toMatchObject({ played: 2, wins: 2 });
    expect(pair.lines[1]).toMatchObject({ played: 2, losses: 2 });
    expect(board.finished).toHaveLength(3);
    expect(board.running).toEqual([]);
  });

  it('keeps a colour per player and refuses one worn by a running opponent', () => {
    setColor('henrik', 'blue');
    expect(code(() => setColor('henrik', '#fff'))).toBe('invalid_request');
    setColor('henrik', 'green');
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    expect(game.colors).toEqual(['blue', 'green']);
    // Kaspar wears blue in a running game with Henrik: no blue for Henrik, and no green for Kaspar.
    expect(code(() => setColor('henrik', 'blue'))).toBe('color_taken');
    expect(code(() => setColor('kaspar', 'green'))).toBe('color_taken');
    // Janne has no game with Henrik, so she may wear green.
    setColor('janne', 'green');
    expect(dashboard('janne').colors.janne).toBe('green');
    // Once the game is over, the colour is free again.
    makeMove('henrik', game.id, { move: { kind: 'surrender' }, moveCount: 0, actionId: aid() });
    setColor('henrik', 'blue');
    expect(dashboard('henrik').colors.henrik).toBe('blue');
  });

  it('keeps a mark per player, shows it to both sides and tells an open board', () => {
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    expect(game.marks).toEqual(['circle', 'circle']);
    expect(code(() => setMark('henrik', 'star'))).toBe('invalid_request');
    const before = readGame('kaspar', game.id);
    const rev = 'game' in before ? before.game.rev : '';
    setMark('henrik', 'cross');
    // Kaspar's open board gets the new mark on its next poll.
    const after = readGame('kaspar', game.id, rev);
    expect('game' in after && after.game.marks).toEqual(['circle', 'cross']);
    // Both may use the same one, and a colour change keeps the mark.
    setMark('kaspar', 'cross');
    setColor('henrik', 'teal');
    expect(dashboard('henrik').marks).toEqual({ kaspar: 'cross', janne: 'circle', henrik: 'cross', eneli: 'circle' });
    expect(dashboard('henrik').colors.henrik).toBe('teal');
    // The friend in a one-phone game always has the circle.
    const local = startLocalGame('henrik', { name: 'Mari', mode: 'endless', target: null, actionId: aid() });
    expect(local.marks).toEqual(['cross', 'circle']);
  });

  it('a mark picked before any colour does not count as a colour change', () => {
    setMark('henrik', 'cross');
    expect(dashboard('henrik').colors.henrik).toBe('green');
    setColor('kaspar', 'green');
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    // Kaspar changed colour last, so Kaspar gives way.
    expect(game.colors[1]).toBe('green');
    expect(game.colors[0]).not.toBe('green');
  });

  it('gives the challenger a free colour when both wear the same one', () => {
    setColor('henrik', 'blue');
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    // Kaspar keeps blue; Henrik moves to the next colour nobody in the family wears.
    expect(game.colors[0]).toBe('blue');
    expect(game.colors[1]).toBe('green');
    expect(dashboard('henrik').colors.henrik).toBe('green');
  });

  it('fixes a clash in an older running game: the latest colour change gives way', () => {
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    // A clash from before the rule, written straight into the table.
    db.prepare("INSERT INTO punktid_players (player, color, updatedAt) VALUES ('kaspar', 'green', '2026-12-01T00:00:00.000Z'), ('henrik', 'green', '2026-12-02T00:00:00.000Z')").run();
    const asKaspar = readGame('kaspar', game.id);
    expect('game' in asKaspar && asKaspar.game.colors).toEqual(['green', 'orange']);
    const colors = dashboard('henrik').colors;
    expect(colors.kaspar).toBe('green');
    expect(colors.henrik).not.toBe('green');
    expect(new Set(Object.values(colors)).size).toBe(4);
  });
});

describe('Punktid on one phone', () => {
  const local = (owner: 'kaspar' | 'henrik', name: unknown = 'Mari', mode: unknown = 'endless', target: unknown = null) =>
    startLocalGame(owner, { name, mode, target, actionId: aid() });

  it('plays both sides from the owner, with the friend by name and in a contrasting colour', () => {
    setColor('henrik', 'green');
    let game = local('henrik');
    expect(game.kind).toBe('local');
    expect(game.names).toEqual(['Henrik', 'Mari']);
    expect(game.colors).toEqual(['green', 'pink']);
    expect(game.turn).toBe(0);
    expect(game.myTurn).toBe(true);
    // The owner moves for whichever side is to move.
    game = dotAt(game, 'henrik', 10, 10);
    expect(game.turn).toBe(1);
    expect(game.mySeat).toBe(1);
    expect(game.myTurn).toBe(true);
    game = dotAt(game, 'henrik', 11, 11);
    expect(game.turn).toBe(0);
    // A resent move is applied once even though the side to move changed.
    const actionId = aid();
    const first = makeMove('henrik', game.id, { move: { kind: 'dot', x: 12, y: 12 }, moveCount: game.moveCount, actionId });
    const again = makeMove('henrik', game.id, { move: { kind: 'dot', x: 12, y: 12 }, moveCount: game.moveCount, actionId });
    expect(again.moveCount).toBe(first.moveCount);
    // Surrender ends it for the side to move (the friend), and the owner wins.
    const over = makeMove('henrik', game.id, { move: { kind: 'surrender' }, moveCount: first.moveCount, actionId: aid() });
    expect(over.status).toBe('finished');
    expect(over.winnerSeat).toBe(0);
  });

  it('keeps local games to their owner, out of the scoreboard, the red dots and the one-game-per-pair rule', () => {
    const one = local('henrik', '  Mari  ');
    const two = local('henrik', '');
    expect(two.names[1]).toBe('Sõber');
    expect(one.names[1]).toBe('Mari');
    // A family game alongside, and more local ones: all fine.
    startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    const board = dashboard('henrik');
    expect(board.local.map((game) => game.id).sort()).toEqual([one.id, two.id].sort());
    expect(board.running).toHaveLength(1);
    expect(board.challengeable).not.toContain('henrik');
    expect(waitingCounts().henrik).toBe(0);
    // Only the owner sees, moves in or deletes them.
    expect(code(() => readGame('eneli', one.id))).toBe('not_found');
    expect(code(() => dotAt(one, 'eneli', 5, 5))).toBe('not_found');
    expect(code(() => deleteLocalGame('eneli', one.id))).toBe('not_found');
    expect(dashboard('eneli').local).toHaveLength(0);
    // A finished local game counts in no scoreboard.
    makeMove('henrik', one.id, { move: { kind: 'surrender' }, moveCount: 0, actionId: aid() });
    const after = dashboard('henrik');
    expect(after.finished).toHaveLength(0);
    expect(after.scoreboard.players.find((entry) => entry.player === 'henrik')!.line.played).toBe(0);
    expect(after.local[0].id).toBe(two.id);
  });

  it('deletes only local games, moves included', () => {
    const game = dotAt(local('kaspar'), 'kaspar', 3, 3);
    deleteLocalGame('kaspar', game.id);
    expect(code(() => readGame('kaspar', game.id))).toBe('not_found');
    expect(db.prepare('SELECT COUNT(*) AS n FROM punktid_moves WHERE gameId = ?').get(game.id)).toEqual({ n: 0 });
    const family = startGame('kaspar', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() });
    expect(code(() => deleteLocalGame('kaspar', family.id))).toBe('forbidden');
  });

  it('validates the name and the rules, and replays a start with the same action id', () => {
    expect(code(() => local('henrik', 'x'.repeat(21)))).toBe('invalid_request');
    expect(code(() => local('henrik', 5))).toBe('invalid_request');
    expect(code(() => local('henrik', 'Mari', 'target', 0))).toBe('invalid_request');
    expect(local('henrik', 'Mari', 'target', 10).target).toBe(10);
    const actionId = aid();
    const first = startLocalGame('henrik', { name: 'Mari', mode: 'endless', target: null, actionId });
    expect(startLocalGame('henrik', { name: 'Mari', mode: 'endless', target: null, actionId }).id).toBe(first.id);
    expect(code(() => startLocalGame('eneli', { name: 'Mari', mode: 'endless', target: null, actionId }))).toBe('invalid_request');
  });
});

describe('Punktid routes', () => {
  const url = (path: string) => `https://example.test/api/parent/punktid${path}`;
  const post = (path: string, body: unknown) => new NextRequest(url(path), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('plays through the handlers in any seat, and refuses a missing seat', async () => {
    const started = await punktidHandlers.start.POST(post('/games?seat=henrik', { opponent: 'janne', mode: 'endless', actionId: aid() }));
    expect(started.status).toBe(200);
    const { game } = await started.json() as { game: GameView };
    const params = { params: Promise.resolve({ gameId: game.id }) };
    const moved = await punktidHandlers.move.POST(post(`/games/${game.id}/moves?seat=janne`, { move: { kind: 'dot', x: 0, y: 0 }, moveCount: 0, actionId: aid() }), params);
    expect(moved.status).toBe(200);
    const wrongTurn = await punktidHandlers.move.POST(post(`/games/${game.id}/moves?seat=janne`, { move: { kind: 'dot', x: 1, y: 0 }, moveCount: 1, actionId: aid() }), params);
    expect(wrongTurn.status).toBe(422);
    expect(await wrongTurn.json()).toMatchObject({ code: 'rule' });
    const noSeat = await punktidHandlers.dashboard.GET(new NextRequest(url('')));
    expect(noSeat.status).toBe(400);
    const read = await punktidHandlers.game.GET(new NextRequest(url(`/games/${game.id}?seat=henrik`)), params);
    const { rev } = (await read.json() as { game: GameView }).game;
    const again = await punktidHandlers.game.GET(new NextRequest(url(`/games/${game.id}?seat=henrik&since=${encodeURIComponent(rev)}`)), params);
    expect(await again.json()).toEqual({ unchanged: true, rev });
    const missing = await punktidHandlers.game.GET(new NextRequest(url('/games/nope?seat=henrik')), { params: Promise.resolve({ gameId: 'nope' }) });
    expect(missing.status).toBe(404);
  });
});

describe('Punktid waiting counts', () => {
  it('counts the running games that wait for each player, a new challenge included', () => {
    expect(waitingCounts()).toEqual({ kaspar: 0, janne: 0, henrik: 0, eneli: 0 });
    const first = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    startGame('eneli', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    expect(waitingCounts()).toEqual({ kaspar: 2, janne: 0, henrik: 0, eneli: 0 });
    dotAt(first, 'kaspar', 0, 0);
    expect(waitingCounts()).toEqual({ kaspar: 1, janne: 0, henrik: 1, eneli: 0 });
    const after = readGame('henrik', first.id);
    makeMove('henrik', first.id, { move: { kind: 'surrender' }, moveCount: 'game' in after ? after.game.moveCount : 0, actionId: aid() });
    expect(waitingCounts()).toEqual({ kaspar: 1, janne: 0, henrik: 0, eneli: 0 });
  });
});

describe('Punktid child routes', () => {
  const url = (path: string) => `https://example.test/api/punktid${path}`;
  const post = (path: string, body: unknown) => new NextRequest(url(path), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  it('keeps every child route shut until a parent opens Punktid to the children', async () => {
    const shut = await childPunktidHandlers.dashboard.GET(new NextRequest(url('?seat=kaspar')));
    expect(shut.status).toBe(403);
    const hidden = await punktidWaitingHandlers.child.GET(new NextRequest(url('/waiting?seat=kaspar')));
    expect(await hidden.json()).toEqual({ open: false, count: 0 });

    const parentPost = (body: unknown) => new NextRequest('https://example.test/api/parent/punktid/children', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    expect((await punktidChildrenOpenHandlers.POST(parentPost({ open: 'yes' }))).status).toBe(400);
    const opened = await punktidChildrenOpenHandlers.POST(parentPost({ open: true }));
    expect(await opened.json()).toEqual({ childrenOpen: true });
    expect((await childPunktidHandlers.dashboard.GET(new NextRequest(url('?seat=kaspar')))).status).toBe(200);

    await punktidChildrenOpenHandlers.POST(parentPost({ open: false }));
    expect((await childPunktidHandlers.dashboard.GET(new NextRequest(url('?seat=kaspar')))).status).toBe(403);
    // The parent area plays every seat either way.
    expect((await punktidHandlers.dashboard.GET(new NextRequest('https://example.test/api/parent/punktid?seat=kaspar'))).status).toBe(200);
  });

  it('lets a child start, play and delete a game on their own phone only while Punktid is open to them', async () => {
    const localBody = () => ({ local: true, name: 'Mari', mode: 'endless', actionId: aid() });
    expect((await childPunktidHandlers.start.POST(post('/games?seat=kaspar', localBody()))).status).toBe(403);
    setPunktidOpenForChildren(true);
    const started = await childPunktidHandlers.start.POST(post('/games?seat=kaspar', localBody()));
    expect(started.status).toBe(200);
    const { game } = await started.json() as { game: GameView };
    expect(game.names).toEqual(['Kaspar', 'Mari']);
    const params = { params: Promise.resolve({ gameId: game.id }) };
    // Janne cannot delete Kaspar's game; Kaspar can.
    expect((await childPunktidHandlers.game.DELETE(new NextRequest(url(`/games/${game.id}?seat=janne`), { method: 'DELETE' }), params)).status).toBe(404);
    const gone = await childPunktidHandlers.game.DELETE(new NextRequest(url(`/games/${game.id}?seat=kaspar`), { method: 'DELETE' }), params);
    expect(gone.status).toBe(200);
    expect(((await gone.json()) as { local: unknown[] }).local).toHaveLength(0);
  });

  it('lets a child play only in their own seat, and a bound device only as its child', async () => {
    setPunktidOpenForChildren(true);
    const asParent = await childPunktidHandlers.dashboard.GET(new NextRequest(url('?seat=henrik')));
    expect(asParent.status).toBe(400);

    const started = await childPunktidHandlers.start.POST(post('/games?seat=kaspar', { opponent: 'janne', mode: 'endless', actionId: aid() }));
    expect(started.status).toBe(200);
    const { game } = await started.json() as { game: GameView };
    expect(game.players).toEqual(['janne', 'kaspar']);

    boundTo = 'kaspar';
    const params = { params: Promise.resolve({ gameId: game.id }) };
    const asOther = await childPunktidHandlers.move.POST(post(`/games/${game.id}/moves?seat=janne`, { move: { kind: 'dot', x: 0, y: 0 }, moveCount: 0, actionId: aid() }), params);
    expect(asOther.status).toBe(403);
    // Reading stays open: the family looks at each other's games.
    const read = await childPunktidHandlers.game.GET(new NextRequest(url(`/games/${game.id}?seat=janne`)), params);
    expect(read.status).toBe(200);

    boundTo = 'janne';
    const moved = await childPunktidHandlers.move.POST(post(`/games/${game.id}/moves?seat=janne`, { move: { kind: 'dot', x: 0, y: 0 }, moveCount: 0, actionId: aid() }), params);
    expect(moved.status).toBe(200);
  });

  it('gives a child their own red-dot count and the parent area all four', async () => {
    setPunktidOpenForChildren(true);
    startGame('henrik', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() });
    const child = await punktidWaitingHandlers.child.GET(new NextRequest(url('/waiting?seat=janne')));
    expect(await child.json()).toEqual({ open: true, count: 1 });
    const parent = await punktidWaitingHandlers.parent.GET();
    expect(await parent.json()).toEqual({ counts: { kaspar: 0, janne: 1, henrik: 0, eneli: 0 }, childrenOpen: true });
  });
});

describe('Punktid board growth to 60 (migration 32, KO 20.12)', () => {
  const fullView = (id: string) => (readGame('henrik', id) as { game: GameView }).game;
  // A game as it was before 20.12: 45 × 45.
  function at45(game: GameView) {
    db.prepare("UPDATE punktid_games SET size = 45, positionJson = '{}' WHERE id = ?").run(game.id);
    return fullView(game.id);
  }

  it('grows a running 45 game to 60, keeps its score, and it plays on and scores across the old edge', () => {
    let game = at45(startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() }));
    expect(game.size).toBe(45);
    // Kaspar (seat 0) rings Henrik's dot at (40,40); Henrik takes the old corner.
    const kaspar: Array<[number, number]> = [[40, 39], [39, 40], [40, 41], [41, 40], [44, 30], [30, 44]];
    const henrik: Array<[number, number]> = [[40, 40], [44, 44], [44, 43], [43, 44], [10, 10], [11, 11]];
    for (let i = 0; i < kaspar.length; i += 1) {
      game = dotAt(game, 'kaspar', ...kaspar[i]);
      game = dotAt(game, 'henrik', ...henrik[i]);
    }
    expect(game.scores).toEqual([1, 0]);
    const before = game;
    // A finished 45 game stays 45.
    const done = at45(startGame('henrik', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() }));
    makeMove('janne', done.id, { move: { kind: 'surrender' }, moveCount: 0, actionId: aid() });

    boardTo60.up(db);

    game = fullView(game.id);
    expect(game.size).toBe(60);
    expect(game.cells).toHaveLength(3600);
    expect(game.scores).toEqual(before.scores);
    expect(game.moveCount).toBe(before.moveCount);
    expect(game.turn).toBe(before.turn);
    expect(game.captures.map((c) => c.outline)).toEqual(before.captures.map((c) => c.outline));
    for (let y = 0; y < 60; y += 1) {
      for (let x = 0; x < 60; x += 1) {
        expect(game.cells[y * 60 + x]).toBe(x < 45 && y < 45 ? before.cells[y * 45 + x] : '.');
      }
    }
    // The stored cache was rewritten (no replay on every read).
    const stored = JSON.parse((db.prepare('SELECT positionJson FROM punktid_games WHERE id = ?').get(game.id) as { positionJson: string }).positionJson) as { cells: string };
    expect(stored.cells).toBe(game.cells);
    expect(fullView(done.id).size).toBe(45);
    // Running it again changes nothing.
    boardTo60.up(db);
    expect(fullView(game.id).cells).toBe(game.cells);

    // Play on: Kaspar rings Henrik's corner group (44,44), (44,43), (43,44),
    // which the old edge held open, using the new points beyond it.
    const ring: Array<[number, number]> = [[44, 42], [43, 43], [42, 44], [43, 45], [44, 45], [45, 44], [45, 43]];
    for (const dot of ring) {
      game = dotAt(game, 'kaspar', ...dot);
      if (game.scores[0] > 1) break;
      game = dotAt(game, 'henrik', 2 + game.moveCount, 2);
    }
    expect(game.scores).toEqual([4, 0]);
    expect(game.status).toBe('running');
    // A dot far out on the new rows is legal.
    game = dotAt(game, 'henrik', 59, 59);
    expect(game.cells[59 * 60 + 59]).toBe('b');
    const moves = db.prepare('SELECT seat, kind, x, y FROM punktid_moves WHERE gameId = ? ORDER BY moveNo').all(game.id) as Array<{ seat: 0 | 1; kind: 'dot'; x: number; y: number }>;
    expect(replay(moves.map((row) => ({ seat: row.seat, move: { kind: 'dot', x: row.x, y: row.y } })), { size: 60, target: null }).cells).toBe(game.cells);
  });

  it('a new game and a new local game start at 60', () => {
    expect(startGame('henrik', { opponent: 'eneli', mode: 'endless', target: null, actionId: aid() }).size).toBe(60);
    expect(startLocalGame('kaspar', { name: 'Mari', mode: 'endless', target: null, actionId: aid() }).size).toBe(60);
  });
});

describe('ending a Punktid game by agreement (KO 22.12)', () => {
  const end = (player: 'kaspar' | 'henrik' | 'eneli', game: GameView, action: string, actionId = aid()) => endGame(player, game.id, { action, moveCount: game.moveCount, actionId });

  // Kaspar rings one dot of Henrik's: 1–0.
  function leading() {
    let game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    for (const [player, x, y] of [['kaspar', 11, 10], ['henrik', 11, 11], ['kaspar', 10, 11], ['henrik', 40, 40], ['kaspar', 12, 11], ['henrik', 42, 42], ['kaspar', 11, 12]] as const) game = dotAt(game, player, x, y);
    expect(game.scores).toEqual([1, 0]);
    return game;
  }

  it('the leader offers, the other accepts, and the leader wins by the score', () => {
    const game = leading();
    const offered = end('kaspar', game, 'offer');
    expect(offered).toMatchObject({ status: 'running', endOffer: 0, turn: 1 });
    expect(offered.rev).not.toBe(game.rev);
    const actionId = aid();
    const done = end('henrik', game, 'accept', actionId);
    expect(done).toMatchObject({ status: 'finished', winnerSeat: 0, endReason: 'passes', endOffer: null, scores: [1, 0] });
    // A resent "yes" changes nothing, and a replay of the moves ends the same way.
    expect(end('henrik', game, 'accept', actionId)).toEqual(done);
    db.prepare("UPDATE punktid_games SET positionJson = 'broken' WHERE id = ?").run(game.id);
    const row = db.prepare('SELECT * FROM punktid_games WHERE id = ?').get(game.id) as Parameters<typeof positionOf>[0];
    expect(positionOf(row)).toMatchObject({ moveCount: done.moveCount, result: { winner: 0, reason: 'passes' } });
    expect(dashboard('kaspar').scoreboard.players.find((entry) => entry.player === 'kaspar')?.line.wins).toBe(1);
  });

  it('shows the offer as waiting; a no, a take-back or playing on clears it', () => {
    let game = leading(); // Henrik's turn
    end('henrik', game, 'offer');
    expect(waitingCounts()).toMatchObject({ kaspar: 1, henrik: 1 });
    expect(end('kaspar', game, 'decline').endOffer).toBeNull();
    end('kaspar', game, 'offer');
    expect(end('kaspar', game, 'decline').endOffer).toBeNull();
    end('kaspar', game, 'offer');
    game = dotAt(game, 'henrik', 30, 30);
    expect(game.endOffer).toBeNull();
    // Your own dot keeps your offer.
    end('kaspar', game, 'offer');
    game = dotAt(game, 'kaspar', 31, 31);
    expect(game.endOffer).toBe(0);
  });

  it('refuses an outsider, an old score, a yes without an offer and a finished game', () => {
    const game = leading();
    expect(code(() => end('eneli', game, 'offer'))).toBe('forbidden');
    expect(code(() => end('kaspar', { ...game, moveCount: 3 }, 'offer'))).toBe('stale');
    expect(code(() => end('henrik', game, 'accept'))).toBe('stale');
    expect(code(() => end('kaspar', game, 'nonsense'))).toBe('invalid_request');
    // Both offering is a yes.
    end('kaspar', game, 'offer');
    expect(end('henrik', game, 'offer').status).toBe('finished');
    expect(code(() => end('kaspar', game, 'offer'))).toBe('rule');
  });

  it('ends a game on one phone at once', () => {
    let game = startLocalGame('kaspar', { name: 'Mari', mode: 'endless', target: null, actionId: aid() });
    game = dotAt(game, 'kaspar', 1, 1);
    expect(end('kaspar', game, 'offer')).toMatchObject({ status: 'finished', winnerSeat: null, endReason: 'passes' });
  });
});
