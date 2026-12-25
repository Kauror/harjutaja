import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';

const sendPush = vi.hoisted(() => vi.fn(async () => ({ sent: 1, failed: 0, removed: 0 })));
vi.mock('@/lib/server/push/send', async (original) => ({ ...(await original<typeof import('@/lib/server/push/send')>()), sendPush, queuePush: vi.fn() }));

const { makeMove, setPunktidOpenForChildren, startGame } = await import('@/lib/server/punktid/games');
const { setPunktidNotices } = await import('@/lib/server/punktid/notices');
const { markWatching, resetWatching } = await import('@/lib/server/punktid/presence');
const { reminderHoursOpen, runPunktidReminders } = await import('@/lib/server/punktid/reminders');

let counter = 0;
const aid = () => `punktid-remind-${++counter}`;
const at = (iso: string) => new Date(iso);
// Wednesday 7.10.2026, a school day; 15:00 Tallinn is 12:00 UTC (summer time).
const START = '2026-10-07T12:00:00.000Z';

function begin(challenger: 'kaspar' | 'janne' | 'henrik', opponent: 'kaspar' | 'janne' | 'henrik') {
  const game = startGame(challenger, { opponent, mode: 'endless', target: null, actionId: aid() });
  db.prepare('UPDATE punktid_games SET startedAt = ? WHERE id = ?').run(START, game.id);
  return game;
}

beforeEach(() => {
  db.exec('DELETE FROM punktid_moves; DELETE FROM punktid_games;');
  for (const player of ['kaspar', 'janne', 'henrik', 'eneli'] as const) setPunktidNotices(player, true);
  setPunktidOpenForChildren(true);
  sendPush.mockClear();
  resetWatching();
});

describe('Punktid turn reminders (KO 19.12)', () => {
  it('reminds after an hour and once more after a day, then stays quiet', async () => {
    const game = begin('henrik', 'kaspar');
    expect(await runPunktidReminders(at('2026-10-07T12:55:00Z'))).toEqual([]);
    await runPunktidReminders(at('2026-10-07T13:05:00Z'));
    expect(sendPush).toHaveBeenCalledWith('kaspar', expect.objectContaining({ title: 'Punktid: Henrik ootab sinu käiku', url: `/kaspar/punktid/${game.id}` }));
    await runPunktidReminders(at('2026-10-07T13:10:00Z'));
    expect(sendPush).toHaveBeenCalledTimes(1);
    await runPunktidReminders(at('2026-10-08T12:05:00Z'));
    await runPunktidReminders(at('2026-10-09T12:05:00Z'));
    expect(sendPush).toHaveBeenCalledTimes(2);
  });

  it('a move starts the count again, now for the other player', async () => {
    const game = begin('henrik', 'kaspar');
    await runPunktidReminders(at('2026-10-07T13:05:00Z'));
    makeMove('kaspar', game.id, { move: { kind: 'dot', x: 3, y: 3 }, moveCount: 0, actionId: aid() });
    db.prepare('UPDATE punktid_games SET lastMoveAt = ? WHERE id = ?').run('2026-10-07T13:10:00.000Z', game.id);
    await runPunktidReminders(at('2026-10-07T13:30:00Z'));
    expect(sendPush).toHaveBeenCalledTimes(1);
    await runPunktidReminders(at('2026-10-07T14:15:00Z'));
    expect(sendPush).toHaveBeenLastCalledWith('parent', expect.objectContaining({ body: 'Henrik, sinu kord!', url: `/vanem/punktid/${game.id}?seat=henrik` }));
  });

  it('waits for daytime, and for the end of a school day for a child', () => {
    expect(reminderHoursOpen('henrik', at('2026-10-07T03:00:00Z'))).toBe(false); // 06:00
    expect(reminderHoursOpen('henrik', at('2026-10-07T06:00:00Z'))).toBe(true); // 09:00
    expect(reminderHoursOpen('kaspar', at('2026-10-07T09:00:00Z'))).toBe(false); // 12:00, school
    expect(reminderHoursOpen('kaspar', at('2026-10-07T13:00:00Z'))).toBe(true); // 16:00
    expect(reminderHoursOpen('kaspar', at('2026-10-10T09:00:00Z'))).toBe(true); // Saturday 12:00
    expect(reminderHoursOpen('kaspar', at('2026-10-10T18:00:00Z'))).toBe(false); // 21:00
  });

  it('sends a child nothing while Punktid is closed to the children, and one reminder for a game a day old', async () => {
    begin('henrik', 'kaspar');
    setPunktidOpenForChildren(false);
    await runPunktidReminders(at('2026-10-09T13:00:00Z'));
    expect(sendPush).not.toHaveBeenCalled();
    setPunktidOpenForChildren(true);
    await runPunktidReminders(at('2026-10-09T13:05:00Z'));
    await runPunktidReminders(at('2026-10-09T13:10:00Z'));
    expect(sendPush).toHaveBeenCalledTimes(1);
  });

  it('sends nothing to a player who switched Punktid notifications off, and still reminds the others (KO 24.12)', async () => {
    setPunktidNotices('kaspar', false);
    begin('henrik', 'kaspar');
    begin('henrik', 'janne');
    expect((await runPunktidReminders(at('2026-10-07T13:05:00Z'))).map((sent) => sent.player)).toEqual(['janne']);
    expect((await runPunktidReminders(at('2026-10-08T13:05:00Z'))).map((sent) => sent.player)).toEqual(['janne']);
    expect(sendPush).not.toHaveBeenCalledWith('kaspar', expect.anything());
  });

  it('sends no reminder while the player has the game open', async () => {
    const game = begin('henrik', 'kaspar');
    markWatching(game.id, 'kaspar', Date.parse('2026-10-07T13:04:55Z'));
    expect(await runPunktidReminders(at('2026-10-07T13:05:00Z'))).toEqual([]);
    expect(await runPunktidReminders(at('2026-10-07T13:10:00Z'))).toMatchObject([{ player: 'kaspar' }]);
  });

  it('tries again after a push failure', async () => {
    begin('kaspar', 'henrik');
    sendPush.mockResolvedValueOnce({ sent: 0, failed: 1, removed: 0 });
    expect(await runPunktidReminders(at('2026-10-07T13:05:00Z'))).toEqual([]);
    expect(await runPunktidReminders(at('2026-10-07T13:10:00Z'))).toMatchObject([{ player: 'henrik', sent: 1 }]);
  });
});
