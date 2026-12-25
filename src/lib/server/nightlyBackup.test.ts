import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import db, { openRawConnection } from '@/lib/db';
import { NIGHTLY_BACKUPS_KEPT, runNightlyBackup } from '@/lib/server/nightlyBackup';

let directory: string;
beforeEach(() => { directory = fs.mkdtempSync(path.join(os.tmpdir(), 'nightly-backup-')); });
afterEach(() => fs.rmSync(directory, { recursive: true, force: true }));

describe('nightly database copy', () => {
  it('writes one whole copy a day after 00:15 Tallinn, and nothing before', async () => {
    db.prepare("INSERT OR REPLACE INTO parent_settings (key, value, updatedAt) VALUES ('nightly_test', 'kept', '')").run();
    expect(await runNightlyBackup(new Date('2026-12-22T22:05:00Z'), directory)).toBeNull(); // 00:05
    expect(await runNightlyBackup(new Date('2026-12-22T22:20:00Z'), directory)).toEqual({ file: 'nightly-2026-12-23.bak', deleted: [] });
    expect(await runNightlyBackup(new Date('2026-12-23T10:00:00Z'), directory)).toBeNull();
    expect(fs.readdirSync(directory)).toEqual(['nightly-2026-12-23.bak']);
    const copy = openRawConnection(path.join(directory, 'nightly-2026-12-23.bak'));
    try {
      expect(copy.prepare("SELECT value FROM parent_settings WHERE key = 'nightly_test'").get()).toEqual({ value: 'kept' });
    } finally {
      copy.close();
    }
  });

  it('keeps the newest copies and never touches the startup copies', async () => {
    for (let day = 1; day <= 16; day += 1) fs.writeFileSync(path.join(directory, `nightly-2026-11-${String(day).padStart(2, '0')}.bak`), '');
    fs.writeFileSync(path.join(directory, 'maths-game.sqlite.2026-01-01.bak'), '');
    const result = await runNightlyBackup(new Date('2026-12-22T10:00:00Z'), directory);
    expect(result?.deleted).toHaveLength(17 - NIGHTLY_BACKUPS_KEPT);
    expect(fs.existsSync(path.join(directory, 'nightly-2026-11-16.bak'))).toBe(true);
    expect(fs.existsSync(path.join(directory, 'nightly-2026-11-01.bak'))).toBe(false);
    expect(fs.existsSync(path.join(directory, 'maths-game.sqlite.2026-01-01.bak'))).toBe(true);
  });
});
