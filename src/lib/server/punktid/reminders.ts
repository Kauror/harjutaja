import db from '@/lib/db';
import { isoToAppDate } from '@/lib/appDate';
import { isDayOff } from '@/lib/schoolHoliday';
import { isChildPunktidPlayer, PUNKTID_NAMES, PUNKTID_PAGES, type PunktidPlayer } from '@/lib/punktid/api';
import { isPunktidOpenForChildren } from '@/lib/server/punktid/games';
import { punktidAudience, punktidNoticesOn } from '@/lib/server/punktid/notices';
import { isWatching } from '@/lib/server/punktid/presence';
import { tallinnMinutes } from '@/lib/server/push/practiceReminderLoop';
import { sendPush, type PushMessage } from '@/lib/server/push/send';

// Turn reminders (KO 19.12): one when a family game has waited an hour for a
// move, one more after a day, then silence. A child's goes to that child's own
// phones, a parent's to the parent devices, which are one group. How many went
// out for the current turn is on the game row (remindersSent, reset by every
// move), so a restart sends nothing twice.

const HOUR_MS = 60 * 60 * 1000;
const FIRST_AFTER_MS = HOUR_MS;
const SECOND_AFTER_MS = 24 * HOUR_MS;
const CHECK_EVERY_MS = 5 * 60 * 1000;
const MAX_TRIES = 4;

type WaitingRow = { id: string; player0: PunktidPlayer; player1: PunktidPlayer; turn: 0 | 1; moveCount: number; startedAt: string; lastMoveAt: string | null; remindersSent: number };

// When a phone may buzz: a reminder due at night or during a school day waits
// until then.
export function reminderHoursOpen(player: PunktidPlayer, now: Date): boolean {
  const minutes = tallinnMinutes(now);
  if (!isChildPunktidPlayer(player)) return minutes >= 8 * 60 && minutes < 22 * 60;
  const from = isDayOff(isoToAppDate(now.toISOString()) ?? '') ? 10 * 60 : 15 * 60;
  return minutes >= from && minutes < 20 * 60;
}

function messageFor(row: WaitingRow, player: PunktidPlayer, second: boolean): PushMessage {
  const opponent = PUNKTID_NAMES[row.turn === 0 ? row.player1 : row.player0];
  const child = isChildPunktidPlayer(player);
  return {
    title: `Punktid: ${opponent} ootab sinu käiku`,
    body: second ? `${PUNKTID_NAMES[player]}, mäng on oodanud üle päeva. Pane oma täpp!` : `${PUNKTID_NAMES[player]}, sinu kord!`,
    url: PUNKTID_PAGES.game(row.id, player, child ? 'child' : 'parent'),
    tag: `punktid-${row.id}`
  };
}

// Failed tries per turn, in memory: a restart only gives a few more.
const failures = new Map<string, number>();

export type TurnReminder = { gameId: string; player: PunktidPlayer; sent: number };

export async function runPunktidReminders(now = new Date()): Promise<TurnReminder[]> {
  const rows = db.prepare(`
    SELECT id, player0, player1, turn, moveCount, startedAt, lastMoveAt, remindersSent
    FROM punktid_games WHERE kind = 'family' AND status = 'running' AND remindersSent < 2
  `).all() as WaitingRow[];
  const outcomes: TurnReminder[] = [];
  for (const row of rows) {
    const waited = now.getTime() - Date.parse(row.lastMoveAt ?? row.startedAt);
    const second = waited >= SECOND_AFTER_MS;
    if (waited < FIRST_AFTER_MS || (row.remindersSent === 1 && !second)) continue;
    const player = row.turn === 0 ? row.player0 : row.player1;
    if (isChildPunktidPlayer(player) && !isPunktidOpenForChildren()) continue;
    if (!punktidNoticesOn(player)) continue;
    // Looking at the board right now: no reminder needed (KO 24.12).
    if (isWatching(row.id, player, now.getTime())) continue;
    if (!reminderHoursOpen(player, now)) continue;
    const result = await sendPush(punktidAudience(player), messageFor(row, player, second));
    const key = `${row.id}:${row.moveCount}`;
    if (result.sent === 0 && result.failed > 0) {
      const tries = (failures.get(key) ?? 0) + 1;
      failures.set(key, tries);
      if (tries < MAX_TRIES) continue;
    }
    failures.delete(key);
    // Only for the turn it was about: a move made meanwhile started a new one.
    // A game first noticed after a whole day gets that one reminder only.
    db.prepare('UPDATE punktid_games SET remindersSent = ?, reminderMoveCount = ? WHERE id = ? AND moveCount = ?').run(second ? 2 : 1, row.moveCount, row.id, row.moveCount);
    outcomes.push({ gameId: row.id, player, sent: result.sent });
  }
  return outcomes;
}

export function startPunktidReminderLoop() {
  if (process.env.PUSH_NOTIFICATIONS?.trim().toLowerCase() === 'off') return null;
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    runPunktidReminders()
      .then((outcomes) => {
        for (const o of outcomes) if (o.sent > 0) console.log(`Punktid reminder ${o.player}: sent (${o.sent})`);
      })
      .catch((error: unknown) => console.error(`Punktid reminder: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => { running = false; });
  };
  const timer = setInterval(tick, CHECK_EVERY_MS);
  timer.unref?.();
  setTimeout(tick, 60_000).unref?.();
  return timer;
}
