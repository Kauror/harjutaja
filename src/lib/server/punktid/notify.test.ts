import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import type { PunktidPlayer } from '@/lib/punktid/api';

const queuePush = vi.hoisted(() => vi.fn());
vi.mock('@/lib/server/push/send', async (original) => ({ ...(await original<typeof import('@/lib/server/push/send')>()), queuePush }));

const { endGame, makeMove, startGame, startLocalGame } = await import('@/lib/server/punktid/games');
const { setPunktidNotices } = await import('@/lib/server/punktid/notices');
const { markWatching, resetWatching, WATCHING_MS } = await import('@/lib/server/punktid/presence');
const { notifyParentTurn, punktidTurnNotice, PUNKTID_NOTICE_GAP_MS, resetPunktidNotices } = await import('@/lib/server/punktid/notify');

let counter = 0;
const aid = () => `punktid-notify-${++counter}`;

beforeEach(() => {
  db.exec('DELETE FROM punktid_moves; DELETE FROM punktid_games; DELETE FROM parent_settings;');
  queuePush.mockClear();
  resetPunktidNotices();
  resetWatching();
});

afterEach(() => vi.useRealTimers());

const facts = (mover: PunktidPlayer, players: [PunktidPlayer, PunktidPlayer | null], turn: 0 | 1, extra: Partial<Parameters<typeof punktidTurnNotice>[0]> = {}) => ({
  gameId: 'pk_1', kind: 'family' as const, players, mover, move: { kind: 'dot' as const, x: 1, y: 1 }, turn, finished: false, ...extra
});

describe('Punktid turn notice for a parent (KO 20.12)', () => {
  it('a child dot that hands the turn to a parent names both and opens the game in the parent seat', () => {
    expect(punktidTurnNotice(facts('kaspar', ['kaspar', 'henrik'], 1))).toEqual({
      title: 'Punktid: Kaspar pani täpi',
      body: 'Henrik, sinu kord!',
      url: '/vanem/punktid/pk_1?seat=henrik',
      tag: 'punktid-pk_1'
    });
    expect(punktidTurnNotice(facts('janne', ['eneli', 'janne'], 0))?.body).toBe('Eneli, sinu kord!');
    expect(punktidTurnNotice(facts('janne', ['eneli', 'janne'], 0, { move: { kind: 'pass' } }))?.title).toBe('Punktid: Janne jättis käigu vahele');
  });

  it('no notice for a parent move, a child against a child, a game on one phone, a surrender or a finished game', () => {
    expect(punktidTurnNotice(facts('henrik', ['kaspar', 'henrik'], 0))).toBeNull();
    expect(punktidTurnNotice(facts('henrik', ['eneli', 'henrik'], 0))).toBeNull();
    expect(punktidTurnNotice(facts('kaspar', ['kaspar', 'janne'], 1))).toBeNull();
    expect(punktidTurnNotice(facts('kaspar', ['kaspar', null], 1, { kind: 'local' }))).toBeNull();
    expect(punktidTurnNotice(facts('kaspar', ['kaspar', 'henrik'], 1, { move: { kind: 'surrender' }, finished: true }))).toBeNull();
    expect(punktidTurnNotice(facts('kaspar', ['kaspar', 'henrik'], 1, { finished: true }))).toBeNull();
  });

  it('sends at most one notice per game in two minutes', () => {
    const t = 1_000_000;
    expect(notifyParentTurn(facts('kaspar', ['kaspar', 'henrik'], 1), t)).toBe(true);
    expect(notifyParentTurn(facts('kaspar', ['kaspar', 'henrik'], 1), t + 60_000)).toBe(false);
    expect(notifyParentTurn(facts('kaspar', ['kaspar', 'henrik'], 1, { gameId: 'pk_2' }), t + 60_000)).toBe(true);
    expect(notifyParentTurn(facts('kaspar', ['kaspar', 'henrik'], 1), t + PUNKTID_NOTICE_GAP_MS)).toBe(true);
    expect(queuePush).toHaveBeenCalledTimes(3);
    expect(queuePush).toHaveBeenCalledWith('parent', expect.objectContaining({ tag: 'punktid-pk_1' }));
  });
});

describe('a game the parent has open (KO 24.12)', () => {
  const move = facts('kaspar', ['kaspar', 'henrik'], 1);

  it('sends nothing when the open board asks for news after the move, and the next move after leaving does notify', () => {
    vi.useFakeTimers();
    markWatching('pk_1', 'henrik');
    vi.advanceTimersByTime(1000);
    notifyParentTurn(move);
    vi.advanceTimersByTime(3000);
    markWatching('pk_1', 'henrik');
    vi.advanceTimersByTime(WATCHING_MS);
    expect(queuePush).not.toHaveBeenCalled();
    // Left a moment later: a dropped notice does not count against the next one.
    vi.advanceTimersByTime(5000);
    notifyParentTurn(move);
    expect(queuePush).toHaveBeenCalledTimes(1);
  });

  it('sends it after a moment when the parent had just closed the board', () => {
    vi.useFakeTimers();
    markWatching('pk_1', 'henrik');
    vi.advanceTimersByTime(1000);
    notifyParentTurn(move);
    expect(queuePush).not.toHaveBeenCalled();
    vi.advanceTimersByTime(WATCHING_MS);
    expect(queuePush).toHaveBeenCalledTimes(1);
  });

  it('another game open, or the other parent looking, does not hold it back', () => {
    markWatching('pk_2', 'henrik');
    markWatching('pk_1', 'eneli');
    notifyParentTurn(move);
    expect(queuePush).toHaveBeenCalledTimes(1);
  });
});

describe('Punktid moves through the server', () => {
  it("a child's move sends exactly one notice to the parent devices; the parent's move, a resent move and a local game none", () => {
    // Henrik challenges Kaspar: Kaspar (seat 0) moves first.
    const game = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    const actionId = aid();
    const moved = makeMove('kaspar', game.id, { move: { kind: 'dot', x: 5, y: 5 }, moveCount: 0, actionId });
    expect(queuePush).toHaveBeenCalledTimes(1);
    expect(queuePush).toHaveBeenCalledWith('parent', { title: 'Punktid: Kaspar pani täpi', body: 'Henrik, sinu kord!', url: `/vanem/punktid/${game.id}?seat=henrik`, tag: `punktid-${game.id}` });
    // The same move resent (lost answer): no second notice.
    makeMove('kaspar', game.id, { move: { kind: 'dot', x: 5, y: 5 }, moveCount: 0, actionId });
    // Henrik answers: the child's turn, no parent notice.
    makeMove('henrik', game.id, { move: { kind: 'dot', x: 6, y: 6 }, moveCount: moved.moveCount, actionId: aid() });
    expect(queuePush).toHaveBeenCalledTimes(1);

    // A game on one phone: never.
    const local = startLocalGame('kaspar', { name: 'Mari', mode: 'endless', target: null, actionId: aid() });
    makeMove('kaspar', local.id, { move: { kind: 'dot', x: 1, y: 1 }, moveCount: 0, actionId: aid() });
    makeMove('kaspar', local.id, { move: { kind: 'dot', x: 2, y: 2 }, moveCount: 1, actionId: aid() });
    // Kaspar against Janne: never.
    const kids = startGame('janne', { opponent: 'kaspar', mode: 'endless', target: null, actionId: aid() });
    makeMove('kaspar', kids.id, { move: { kind: 'dot', x: 1, y: 1 }, moveCount: 0, actionId: aid() });
    expect(queuePush).toHaveBeenCalledTimes(1);
  });

  it('a parent who switched Punktid notifications off gets no move, challenge or offer notice; the other parent still does', () => {
    setPunktidNotices('henrik', false);
    const game = startGame('kaspar', { opponent: 'henrik', mode: 'endless', target: null, actionId: aid() });
    const mine = makeMove('henrik', game.id, { move: { kind: 'dot', x: 1, y: 1 }, moveCount: 0, actionId: aid() });
    const moved = makeMove('kaspar', game.id, { move: { kind: 'dot', x: 2, y: 2 }, moveCount: mine.moveCount, actionId: aid() });
    endGame('kaspar', game.id, { action: 'offer', moveCount: moved.moveCount, actionId: aid() });
    expect(queuePush).not.toHaveBeenCalled();
    startGame('kaspar', { opponent: 'eneli', mode: 'endless', target: null, actionId: aid() });
    expect(queuePush).toHaveBeenCalledTimes(1);
    setPunktidNotices('henrik', true);
    startGame('janne', { opponent: 'henrik', mode: 'endless', target: null, actionId: aid() });
    expect(queuePush).toHaveBeenCalledTimes(2);
  });

  it('a refused move sends nothing', () => {
    const game = startGame('eneli', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() });
    expect(() => makeMove('janne', game.id, { move: { kind: 'dot', x: 99, y: 1 }, moveCount: 0, actionId: aid() })).toThrow();
    expect(queuePush).not.toHaveBeenCalled();
    makeMove('janne', game.id, { move: { kind: 'dot', x: 1, y: 1 }, moveCount: 0, actionId: aid() });
    expect(queuePush).toHaveBeenCalledWith('parent', expect.objectContaining({ body: 'Eneli, sinu kord!', url: `/vanem/punktid/${game.id}?seat=eneli` }));
  });

  it("a child's challenge and offer to stop reach the parent; the parent's own, and the parent area playing a child, do not", () => {
    const game = startGame('kaspar', { opponent: 'henrik', mode: 'endless', target: null, actionId: aid() });
    expect(queuePush).toHaveBeenLastCalledWith('parent', expect.objectContaining({ title: 'Punktid: Kaspar kutsus sind mängima', url: `/vanem/punktid/${game.id}?seat=henrik` }));
    endGame('kaspar', game.id, { action: 'offer', moveCount: 0, actionId: aid() });
    expect(queuePush).toHaveBeenLastCalledWith('parent', expect.objectContaining({ title: 'Punktid: Kaspar pakub mängu lõpetada' }));
    expect(queuePush).toHaveBeenCalledTimes(2);
    startGame('henrik', { opponent: 'janne', mode: 'endless', target: null, actionId: aid() });
    startGame('janne', { opponent: 'eneli', mode: 'endless', target: null, actionId: aid() }, { quiet: true });
    expect(queuePush).toHaveBeenCalledTimes(2);
  });
});
