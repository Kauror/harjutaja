import { isChildPunktidPlayer, PUNKTID_NAMES, PUNKTID_PAGES, type PunktidPlayer } from '@/lib/punktid/api';
import type { PunktidMove, Seat } from '@/lib/punktid/engine';
import { queuePush, type PushMessage } from '@/lib/server/push/send';
import { punktidNoticesOn } from '@/lib/server/punktid/notices';
import { unlessWatching } from '@/lib/server/punktid/presence';

// A push to the parent's devices when Kaspar or Janne moves in a Punktid game
// against a parent and it is now the parent's turn (KO 20.12: "I get a
// notification that Kaspar is playing the dots game, then I open it and place
// my dot"). Only family games, only a child's dot or pass that hands the
// turn to a parent; not parent against parent, not a game on one phone, and
// not a move that ends the game. The parent devices are one group today
// ("Vanema seade"), so the text names which parent's turn it is. A tap opens
// the game in that parent's seat. A parent who switched their own Punktid
// notifications off (notices.ts) gets none of the notices here, and neither does one who
// has that very game open (presence.ts).

export type MoveFacts = {
  gameId: string;
  kind: 'family' | 'local';
  players: [PunktidPlayer, PunktidPlayer | null];
  mover: PunktidPlayer;
  move: PunktidMove;
  // After the move.
  turn: Seat;
  finished: boolean;
};

export function punktidTurnNotice(facts: MoveFacts): PushMessage | null {
  if (facts.kind !== 'family' || facts.finished) return null;
  if (facts.move.kind !== 'dot' && facts.move.kind !== 'pass') return null;
  if (!isChildPunktidPlayer(facts.mover)) return null;
  const parent = facts.players[facts.turn];
  if (!parent || isChildPunktidPlayer(parent)) return null;
  const child = PUNKTID_NAMES[facts.mover];
  const name = PUNKTID_NAMES[parent];
  return {
    title: facts.move.kind === 'pass' ? `Punktid: ${child} jättis käigu vahele` : `Punktid: ${child} pani täpi`,
    body: `${name}, sinu kord!`,
    url: PUNKTID_PAGES.game(facts.gameId, parent, 'parent'),
    // A newer notice for the same game replaces the older one on the phone.
    tag: `punktid-${facts.gameId}`
  };
}

// At most one notice per game in this window. A child can only move again
// after the parent has, so this only thins out a quick back-and-forth. Only
// notices really sent count.
export const PUNKTID_NOTICE_GAP_MS = 2 * 60 * 1000;
const lastSent = new Map<string, number>();

export function notifyParentTurn(facts: MoveFacts, now = Date.now()) {
  const notice = punktidTurnNotice(facts);
  const parent = facts.players[facts.turn];
  if (!notice || !parent || !punktidNoticesOn(parent)) return false;
  const last = lastSent.get(facts.gameId);
  if (last !== undefined && now - last < PUNKTID_NOTICE_GAP_MS) return false;
  unlessWatching(facts.gameId, parent, () => {
    lastSent.set(facts.gameId, now);
    if (lastSent.size > 500) {
      for (const [id, at] of lastSent) if (now - at >= PUNKTID_NOTICE_GAP_MS) lastSent.delete(id);
    }
    queuePush('parent', notice);
  });
  return true;
}

// A child challenged a parent, who moves first (quality check 22.12: such a
// game could wait for days unseen).
export function notifyParentChallenge(gameId: string, challenger: PunktidPlayer, challenged: PunktidPlayer) {
  if (!isChildPunktidPlayer(challenger) || isChildPunktidPlayer(challenged) || !punktidNoticesOn(challenged)) return false;
  queuePush('parent', {
    title: `Punktid: ${PUNKTID_NAMES[challenger]} kutsus sind mängima`,
    body: `${PUNKTID_NAMES[challenged]}, sinu kord alustada!`,
    url: PUNKTID_PAGES.game(gameId, challenged, 'parent'),
    tag: `punktid-${gameId}`
  });
  return true;
}

// A child offered a parent to end the game by the score.
export function notifyParentEndOffer(gameId: string, from: PunktidPlayer, to: PunktidPlayer) {
  if (!isChildPunktidPlayer(from) || isChildPunktidPlayer(to) || !punktidNoticesOn(to)) return false;
  unlessWatching(gameId, to, () => queuePush('parent', {
    title: `Punktid: ${PUNKTID_NAMES[from]} pakub mängu lõpetada`,
    body: `${PUNKTID_NAMES[to]}, kas oled nõus? Seis otsustab võitja.`,
    url: PUNKTID_PAGES.game(gameId, to, 'parent'),
    tag: `punktid-${gameId}`
  }));
  return true;
}

// For tests.
export function resetPunktidNotices() {
  lastSent.clear();
}
