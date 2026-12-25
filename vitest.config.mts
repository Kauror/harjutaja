import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  test: {
    environment: 'node',
    // e2e/*.test.ts: unit tests of the browser suite's own helpers (the
    // browser specs are *.spec.ts and run under Playwright).
    include: ['src/**/*.test.ts', 'e2e/**/*.test.ts', 'scripts/**/*.test.ts'],
    // Each test file runs in its own fork with a fresh in-memory SQLite DB, so
    // integration tests never touch a real database file.
    env: { MATHS_GAME_DB_FILE: ':memory:' },
    // Reward/reconciliation tests build a real better-sqlite3 DB per test; keep
    // them isolated but allow the suite to run in-process.
    pool: 'forks',
    // A few tests replay thousands of generated questions; the default 5 s is
    // too short for them on a busy machine.
    testTimeout: 20_000
  },
  // tsconfig keeps JSX for Next.js; tests that render a component need it compiled.
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) }
  }
});
