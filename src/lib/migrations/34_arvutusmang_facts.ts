import { type Migration } from '@/lib/migrations/helpers';

// Arvutusmäng (KO 23.12): adding and subtracting within 20 on the
// Korrutusmäng engine. Its facts live in korrutusmang_facts beside the
// multiplication ones, so the op CHECK has to allow 'add' and 'sub'. SQLite
// cannot alter a CHECK: the table is rebuilt with every row kept.
export const migration: Migration = {
  id: 34,
  name: 'arvutusmang_facts',
  checksumSource: 'arvutusmang_facts:v1:2026-12-23',
  up: (connection) => {
    const table = connection.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'korrutusmang_facts'").get() as { sql: string } | undefined;
    if (!table || table.sql.includes("'add'")) return;
    connection.exec(`
      CREATE TABLE korrutusmang_facts_next (
        learner TEXT NOT NULL CHECK (learner IN ('kaspar', 'janne')),
        factKey TEXT NOT NULL,
        a INTEGER NOT NULL,
        b INTEGER NOT NULL,
        op TEXT NOT NULL CHECK (op IN ('mul', 'div', 'add', 'sub')),
        seen INTEGER NOT NULL DEFAULT 0,
        firstTry INTEGER NOT NULL DEFAULT 0,
        wrong INTEGER NOT NULL DEFAULT 0,
        days INTEGER NOT NULL DEFAULT 0,
        fastDays INTEGER NOT NULL DEFAULT 0,
        lastDay TEXT,
        lastFastDay TEXT,
        learntAt TEXT,
        lastSeenAt TEXT NOT NULL,
        PRIMARY KEY (learner, factKey)
      );
      INSERT INTO korrutusmang_facts_next (learner, factKey, a, b, op, seen, firstTry, wrong, days, fastDays, lastDay, lastFastDay, learntAt, lastSeenAt)
        SELECT learner, factKey, a, b, op, seen, firstTry, wrong, days, fastDays, lastDay, lastFastDay, learntAt, lastSeenAt FROM korrutusmang_facts;
      DROP TABLE korrutusmang_facts;
      ALTER TABLE korrutusmang_facts_next RENAME TO korrutusmang_facts;
    `);
  }
};
