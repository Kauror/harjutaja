import db from '@/lib/db';
import { isChildPunktidPlayer, PUNKTID_PLAYERS, type PunktidPlayer } from '@/lib/punktid/api';
import { subscriptionsFor, type PushAudience } from '@/lib/server/push/store';

// Whether a player wants phone notifications from Punktid (KO 24.12), each
// player's own switch on the Punktid settings page. It covers every Punktid
// notice meant for that player and nothing else: the 17:00 practice reminder
// and the parent's approval notices never look here. On until switched off;
// only the "off" is stored, one parent_settings row per player.

const noticesKey = (player: PunktidPlayer) => `punktid_notices_off:${player}`;

export function punktidNoticesOn(player: PunktidPlayer): boolean {
  return db.prepare('SELECT 1 FROM parent_settings WHERE key = ?').get(noticesKey(player)) === undefined;
}

export function setPunktidNotices(player: PunktidPlayer, on: boolean) {
  if (on) db.prepare('DELETE FROM parent_settings WHERE key = ?').run(noticesKey(player));
  else db.prepare('INSERT OR REPLACE INTO parent_settings (key, value, updatedAt) VALUES (?, ?, ?)').run(noticesKey(player), '1', new Date().toISOString());
}

export function punktidNotices(): Record<PunktidPlayer, boolean> {
  return Object.fromEntries(PUNKTID_PLAYERS.map((player) => [player, punktidNoticesOn(player)])) as Record<PunktidPlayer, boolean>;
}

// Whose phones a player's notices go to: a child's own, or the parent devices,
// which are one group.
export const punktidAudience = (player: PunktidPlayer): PushAudience => (isChildPunktidPlayer(player) ? player : 'parent');

// Whether any phone would get them: a parent switches notifications on per device.
export const hasNoticePhone = (player: PunktidPlayer): boolean => subscriptionsFor(punktidAudience(player)).length > 0;
