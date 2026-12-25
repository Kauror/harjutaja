import { POLL_MY_TURN_MS, type PunktidPlayer } from '@/lib/punktid/api';

// Who has which game open right now (KO 24.12: no notification about a game
// the player is looking at). An open board asks the server for news every few
// seconds and stops as soon as the app is closed, locked or in the background
// (PunktidGame), so a recent question means the board is on screen. In memory
// only: after a restart the next question fills it again. On globalThis
// because the route that reads a game and the one that takes a move may each
// have their own copy of this module.

// Longer than the slowest poll.
export const WATCHING_MS = POLL_MY_TURN_MS + 5_000;

const shared = globalThis as typeof globalThis & { punktidSeen?: Map<string, number> };
const seen = (shared.punktidSeen ??= new Map<string, number>());
const keyOf = (gameId: string, player: PunktidPlayer) => `${gameId}:${player}`;

export function markWatching(gameId: string, player: PunktidPlayer, now = Date.now()) {
  seen.set(keyOf(gameId, player), now);
  if (seen.size > 500) {
    for (const [key, at] of seen) if (now - at > WATCHING_MS) seen.delete(key);
  }
}

export function isWatching(gameId: string, player: PunktidPlayer, now = Date.now()): boolean {
  const at = seen.get(keyOf(gameId, player));
  return at !== undefined && now - at <= WATCHING_MS;
}

// Runs `notify` at once when the player does not have the game open. When they
// seem to, waits one round of polling: if the board asked again it has shown
// the news and nothing is sent; if it did not, the player had just left.
export function unlessWatching(gameId: string, player: PunktidPlayer, notify: () => void) {
  const now = Date.now();
  if (!isWatching(gameId, player, now)) {
    notify();
    return;
  }
  setTimeout(() => {
    if ((seen.get(keyOf(gameId, player)) ?? 0) > now) return;
    try {
      notify();
    } catch (error) {
      console.error(`Punktid notice: ${error instanceof Error ? error.message : String(error)}`);
    }
  }, WATCHING_MS).unref?.();
}

// For tests.
export function resetWatching() {
  seen.clear();
}
