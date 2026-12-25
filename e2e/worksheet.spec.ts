import Database from 'better-sqlite3';
import { expect, test } from './test';
import { authenticateFamily } from './auth';
import { E2E_DB_FILE } from './config';
import { navigateStable } from './navigation';

// The parent's printable worksheet: opened from Täna, built from the child's
// wrong answers, and printed as one page of exercises and one of answers.

test('the parent prints a worksheet of the child\'s weak topic', async ({ page, browserName }) => {
  // Signing in first: the app creates the tables on its first request.
  await authenticateFamily(page);
  const sqlite = new Database(E2E_DB_FILE);
  // Many, so that it stays the weakest topic whatever wrong answers the other
  // specs have left in the shared database.
  const questions = Array.from({ length: 200 }, (_, index) => ({
    id: `q${index}`, category: 'Korrutamine', difficulty: 'Lihtne', question: `${index % 8 + 2} × 7 = ?`, correctAnswer: (index % 8 + 2) * 7, isCorrect: false, userAnswer: '1'
  }));
  const { lastInsertRowid } = sqlite.prepare(`
    INSERT INTO attempts (createdAt, category, difficulty, questionCount, score, elapsedSeconds, questions, learner, subject, topic)
    VALUES (?, 'Korrutamine', 'Lihtne', 200, 0, 60, ?, 'kaspar', 'matemaatika', 'korrutamine')
  `).run(new Date().toISOString(), JSON.stringify(questions));
  try {
    // Without the parent session the address shows no child's results.
    await navigateStable(page, '/vanem/tooleht/kaspar');
    await expect(page.getByText('Eelvaade on ainult lapsevanemale.')).toBeVisible();

    await navigateStable(page, '/vanem');
    const password = page.getByLabel('Sisesta parool');
    await password.click();
    await password.pressSequentially('e2e-parent-password');
    await page.getByRole('button', { name: 'Sisene' }).click();
    await page.getByRole('button', { name: /Prinditav tööleht/ }).click();
    await page.getByRole('link', { name: 'Kaspari tööleht' }).click();

    const exercises = page.getByRole('article', { name: 'Ülesanded' });
    const answers = page.getByRole('article', { name: 'Vastused' });
    await expect(exercises.getByRole('heading', { level: 3 }).first()).toHaveText('Korrutamine');
    await expect(exercises.getByRole('heading', { level: 3 })).toHaveCount(3);
    expect(await answers.getByRole('listitem').count()).toBe(await exercises.getByRole('listitem').count());

    const before = await exercises.innerText();
    await page.getByRole('link', { name: 'Uued ülesanded' }).click();
    await expect(page).toHaveURL(/leht=2/);
    await expect.poll(() => exercises.innerText()).not.toBe(before);

    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('button', { name: 'Prindi' })).toBeHidden();
    await expect(answers).toBeVisible();
    if (browserName === 'chromium') {
      const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
      expect(pdf.match(/\/Type \/Page\b/gu)).toHaveLength(2);
    }
  } finally {
    sqlite.prepare('DELETE FROM attempts WHERE id = ?').run(lastInsertRowid);
    sqlite.close();
  }
});
