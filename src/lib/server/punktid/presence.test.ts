import { NextRequest } from 'next/server';
import { beforeEach, expect, it, vi } from 'vitest';
import type { PunktidPlayer } from '@/lib/punktid/api';

vi.mock('@/lib/server/http/parentGuard', async (original) => ({ ...(await original<typeof import('@/lib/server/http/parentGuard')>()), requireParentSession: async () => undefined }));

const { childPunktidHandlers, punktidHandlers } = await import('@/lib/server/punktid/http');
const { setPunktidOpenForChildren, startGame } = await import('@/lib/server/punktid/games');
const { isWatching, resetWatching } = await import('@/lib/server/punktid/presence');

beforeEach(() => resetWatching());

it("reading a game marks the player's own screen as open; the parent area in a child's seat does not", async () => {
  setPunktidOpenForChildren(true);
  const { id } = startGame('henrik', { opponent: 'kaspar', mode: 'endless', target: null, actionId: 'punktid-presence-1' });
  const read = (handlers: typeof punktidHandlers, seat: PunktidPlayer) =>
    handlers.game.GET(new NextRequest(`http://localhost/api?seat=${seat}`), { params: Promise.resolve({ gameId: id }) });

  expect((await read(punktidHandlers, 'kaspar')).status).toBe(200);
  expect(isWatching(id, 'kaspar')).toBe(false);
  expect((await read(punktidHandlers, 'henrik')).status).toBe(200);
  expect(isWatching(id, 'henrik')).toBe(true);
  expect((await read(childPunktidHandlers, 'kaspar')).status).toBe(200);
  expect(isWatching(id, 'kaspar')).toBe(true);
});
