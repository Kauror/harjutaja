import Database from 'better-sqlite3';
import { expect, test, type Page } from './test';
import { authenticateFamily } from './auth';
import { E2E_DB_FILE } from './config';
import { navigateStable } from './navigation';

// Kaspar's English words on paper: the parent picks a unit and prints all of it
// or only the words he does not know. The units are inserted directly and
// removed again, because every spec shares one database.

const WORDS = 60;
const KNOWN = 50;

function insertUnits(sqlite: InstanceType<typeof Database>, first: number) {
  const now = new Date().toISOString();
  const ids = [`e2e-print-${first}`, `e2e-print-${first + 1}`];
  ids.forEach((id, unitIndex) => {
    sqlite.prepare('INSERT INTO english_vocab_units (id, unitNumber, title, published, contentVersion, createdAt, updatedAt) VALUES (?, ?, ?, 0, 1, ?, ?)').run(id, first + unitIndex, 'Printing', now, now);
    for (let index = 1; index <= WORDS; index += 1) {
      const wordId = `${id}-${index}`;
      sqlite.prepare('INSERT INTO english_vocab_words (id, unitId, position, estonian, english, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(wordId, id, index, index % 9 === 0 ? `pikem eestikeelne väljend ${index}` : `sõna ${index}`, `word ${index}`, now, now);
      if (unitIndex === 0 && index <= KNOWN) sqlite.prepare("INSERT INTO english_vocab_word_stats (learner, wordId, testCorrect, updatedAt) VALUES ('kaspar', ?, 1, ?)").run(wordId, now);
    }
  });
  return () => {
    for (const id of ids) {
      sqlite.prepare('DELETE FROM english_vocab_word_stats WHERE wordId IN (SELECT id FROM english_vocab_words WHERE unitId = ?)').run(id);
      sqlite.prepare('DELETE FROM english_vocab_words WHERE unitId = ?').run(id);
      sqlite.prepare('DELETE FROM english_vocab_units WHERE id = ?').run(id);
    }
  };
}

async function pdfPages(page: Page) {
  return (await page.pdf({ preferCSSPageSize: true })).toString('latin1').match(/\/Type \/Page\b/gu)?.length;
}

test('the parent prints a whole unit or only the words Kaspar does not know', async ({ page, browserName }, testInfo) => {
  const first = (browserName === 'webkit' ? 901 : 801) + testInfo.retry * 10;
  // Signing in first: the app creates the tables on its first request.
  await authenticateFamily(page);
  const sqlite = new Database(E2E_DB_FILE);
  const remove = insertUnits(sqlite, first);
  try {
    await navigateStable(page, '/vanem/tooleht/kaspar/sonad');
    await expect(page.getByText('Eelvaade on ainult lapsevanemale.')).toBeVisible();

    await navigateStable(page, '/vanem');
    const password = page.getByLabel('Sisesta parool');
    await password.click();
    await password.pressSequentially('e2e-parent-password');
    await page.getByRole('button', { name: 'Sisene' }).click();
    await page.getByRole('button', { name: /Prinditav tööleht/ }).click();
    await page.getByRole('link', { name: 'Kaspari inglise keele sõnad' }).click();

    // A unit he has not started is printed whole.
    const fresh = page.locator('.ws-units li').filter({ hasText: `Unit ${first + 1} ` });
    await expect(fresh).toContainText('Kaspar pole veel alustanud');
    await expect(fresh.getByRole('link')).toHaveCount(1);

    const started = page.locator('.ws-units li').filter({ hasText: `Unit ${first} ` });
    await expect(started).toContainText(`Kaspar ei oska veel ${WORDS - KNOWN}`);
    await started.getByRole('link', { name: /ainult oskamata/ }).click();
    const exercises = page.getByRole('article', { name: 'Ülesanded' });
    const answers = page.getByRole('article', { name: 'Vastused' });
    await expect(exercises.getByRole('listitem')).toHaveCount(WORDS - KNOWN);
    await expect(answers.getByRole('listitem').first()).toContainText(`word ${KNOWN + 1}`);
    await expect(exercises).not.toContainText('word ');
    if (browserName === 'chromium') expect(await pdfPages(page)).toBe(2);

    await page.getByRole('link', { name: /kõik sõnad/ }).click();
    await expect(exercises.getByRole('listitem')).toHaveCount(WORDS);
    await expect(answers.getByRole('listitem')).toHaveCount(WORDS);
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('button', { name: 'Prindi' })).toBeHidden();
    // Two pages of words, one of answers.
    if (browserName === 'chromium') expect(await pdfPages(page)).toBe(3);
  } finally {
    remove();
    sqlite.close();
  }
});
