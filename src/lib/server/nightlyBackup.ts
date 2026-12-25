import fs from 'node:fs';
import path from 'node:path';
import db, { configuredDatabaseFile, openRawConnection, type DatabaseConnection } from '@/lib/db';
import { appClock } from '@/lib/schoolTimetable';

// One clean copy of the database a night (quality check 22.12). The server's
// own nightly backup copies the live file while the app writes to it, so that
// copy can be torn; the app's verified copy was made only at startup. This one
// uses SQLite's online backup, is checked, and only then gets its final name,
// so every nightly-*.bak file is a whole database. It is made right after
// midnight, before the server's backup runs, which then picks it up too.
//
// The name differs from the startup copies' ("<database>.<time>.bak"), so the
// two kinds never push each other out (applyBackupRetention).

const RUN_AFTER_MINUTES = 15; // 00:15 Tallinn
const CHECK_EVERY_MS = 10 * 60 * 1000;
export const NIGHTLY_BACKUPS_KEPT = 14;

export type NightlyBackupResult = { file: string; deleted: string[] };

function assertWhole(file: string) {
  const copy = openRawConnection(file);
  try {
    // The copy inherits WAL mode; without it no -wal/-shm files are left beside it.
    copy.pragma('journal_mode = DELETE');
    const result = String(copy.pragma('quick_check', { simple: true }));
    if (result !== 'ok') throw new Error(`the copy failed quick_check: ${result.slice(0, 200)}`);
  } finally {
    copy.close();
  }
}

export function nightlyBackupDirectory() {
  return path.resolve(process.env.MATHS_GAME_BACKUP_DIR || path.join(path.dirname(path.resolve(configuredDatabaseFile())), 'backups'));
}

// Returns null when nothing was due: before 00:15, or today's copy exists.
export async function runNightlyBackup(
  now = new Date(),
  directory = nightlyBackupDirectory(),
  connection: DatabaseConnection = db
): Promise<NightlyBackupResult | null> {
  const clock = appClock(now);
  if (clock.minutes < RUN_AFTER_MINUTES) return null;
  const file = path.join(directory, `nightly-${clock.date}.bak`);
  if (fs.existsSync(file)) return null;
  fs.mkdirSync(directory, { recursive: true });
  const partial = `${file}.partial`;
  fs.rmSync(partial, { force: true });
  try {
    await connection.backup(partial);
    assertWhole(partial);
    fs.renameSync(partial, file);
  } finally {
    fs.rmSync(partial, { force: true });
  }
  const old = fs.readdirSync(directory).filter((name) => /^nightly-\d{4}-\d{2}-\d{2}\.bak$/.test(name)).sort().reverse().slice(NIGHTLY_BACKUPS_KEPT);
  for (const name of old) fs.rmSync(path.join(directory, name));
  return { file: path.basename(file), deleted: old };
}

// Started from src/instrumentation.ts in the verified production server.
export function startNightlyBackupLoop() {
  let running = false;
  const tick = () => {
    if (running) return;
    running = true;
    runNightlyBackup()
      .then((result) => {
        if (result) console.log(`Nightly database copy written: ${result.file}${result.deleted.length ? `, ${result.deleted.length} old removed` : ''}`);
      })
      .catch((error: unknown) => console.error(`Nightly database copy: ${error instanceof Error ? error.message : String(error)}`))
      .finally(() => { running = false; });
  };
  const timer = setInterval(tick, CHECK_EVERY_MS);
  timer.unref?.();
  setTimeout(tick, 180_000).unref?.();
  return timer;
}
