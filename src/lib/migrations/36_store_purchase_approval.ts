import { type Migration } from '@/lib/migrations/helpers';

// A shop purchase waits for a parent's yes (KO 26.12). NULL means nothing to
// decide: purchases made before this, stickers and streak freezes.
export const migration: Migration = {
  id: 36,
  name: 'store_purchase_approval',
  checksumSource: 'store_purchase_approval:v1:2026-12-26',
  up: (connection) => {
    const columns = connection.prepare('PRAGMA table_info(store_purchases)').all() as Array<{ name: string }>;
    if (columns.some((column) => column.name === 'approvalStatus')) return;
    connection.exec(`
      ALTER TABLE store_purchases ADD COLUMN approvalStatus TEXT CHECK (approvalStatus IN ('pending', 'approved', 'rejected'));
      ALTER TABLE store_purchases ADD COLUMN approvalResolvedAt TEXT;
    `);
  }
};
