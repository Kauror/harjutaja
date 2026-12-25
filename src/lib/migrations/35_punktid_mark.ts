import { type Migration } from '@/lib/migrations/helpers';

// Punktid: each player's mark on the board, a circle or an X (KO 24.12).
// Beside the colour, because the opponent's screen shows it too. Everyone
// starts with the circle the board always had.
export const migration: Migration = {
  id: 35,
  name: 'punktid_mark',
  checksumSource: 'punktid_mark:v1:2026-12-24',
  up: (connection) => {
    const columns = connection.prepare('PRAGMA table_info(punktid_players)').all() as Array<{ name: string }>;
    if (columns.some((column) => column.name === 'mark')) return;
    connection.exec("ALTER TABLE punktid_players ADD COLUMN mark TEXT NOT NULL DEFAULT 'circle' CHECK (mark IN ('circle', 'cross'))");
  }
};
