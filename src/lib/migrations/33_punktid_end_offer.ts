import { type Migration } from '@/lib/migrations/helpers';

// Punktid: ending a game by agreement (KO 22.12). The seat that has offered to
// stop, or NULL. Accepted, the game ends as two passes in a row, which the
// moves and the endReason CHECK already know, so nothing else changes.
export const migration: Migration = {
  id: 33,
  name: 'punktid_end_offer',
  checksumSource: 'punktid_end_offer:v1:2026-12-22',
  up: (connection) => {
    const columns = connection.prepare('PRAGMA table_info(punktid_games)').all() as Array<{ name: string }>;
    if (columns.some((column) => column.name === 'endOfferSeat')) return;
    connection.exec('ALTER TABLE punktid_games ADD COLUMN endOfferSeat INTEGER CHECK (endOfferSeat IS NULL OR endOfferSeat IN (0, 1))');
  }
};
