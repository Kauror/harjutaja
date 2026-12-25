import { expect, test, type Page } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';
import { ARVUTUSMANG_EXERCISE_ID } from '../src/lib/korrutusmang/exercise';

// Arvutusmäng: Janne's adding and subtracting game on the Korrutusmäng
// engine. The parent switches it on, the door appears on Janne's page, she
// plays the first level to the end and the next one opens.

async function parentLogin(page: Page) {
  await navigateStable(page, '/vanem/halda?tab=harjutused');
  const password = page.getByLabel('Sisesta parool');
  if (await password.count() > 0) {
    await password.click();
    await password.pressSequentially('e2e-parent-password');
    const libraryLoaded = page.waitForResponse((response) => response.url().endsWith('/api/parent/learning-exercises') && response.ok());
    await page.getByRole('button', { name: 'Sisene' }).click();
    await libraryLoaded;
  }
  await expect(page.locator('.learning-compact-row').first()).toBeVisible();
}

async function switchOnForJanne(page: Page) {
  await parentLogin(page);
  const cookies = await page.context().cookies();
  const token = cookies.find((cookie) => cookie.name === 'parent_csrf')?.value ?? '';
  const changed = await page.request.patch('/api/parent/learning-exercises', {
    headers: { 'content-type': 'application/json', origin: 'http://localhost:3000', 'x-csrf-token': decodeURIComponent(token) },
    data: { exerciseId: ARVUTUSMANG_EXERCISE_ID, learner: 'janne', status: 'permanent' }
  });
  expect(changed.ok(), await changed.text()).toBe(true);
  // The parent leaves; otherwise the child page opens in read-only peek mode.
  await page.context().clearCookies({ name: 'parent_session' });
  await page.context().clearCookies({ name: 'harjutaja_peek' });
}

// Level 1 asks only "a + b = ?" with a picture and the answer among the buttons.
async function answerCurrent(page: Page) {
  const prompt = (await page.locator('.kmg-prompt').textContent())!.trim();
  const match = /^(\d+) \+ (\d+) = \?$/u.exec(prompt);
  if (!match) throw new Error(`Unknown prompt: ${prompt}`);
  await expect(page.locator('.kmg-things')).toBeVisible();
  const answer = String(Number(match[1]) + Number(match[2]));
  await page.locator('.kmg-option').filter({ hasText: new RegExp(`^${answer}$`) }).click();
  await expect(page.locator('.kmg-feedback')).toHaveAttribute('data-correct', 'true');
}

test('Janne plays the first Arvutusmäng level and the next one opens', async ({ page }) => {
  test.setTimeout(90_000);
  // The current level's node pulses forever, so it is never "stable" for a
  // click; the game turns every animation off for reduced motion.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 375, height: 812 });
  await authenticateFamily(page);

  // Hidden until the parent switches it on.
  await navigateStable(page, '/janne');
  await expect(page.locator('.child-exercise-section')).toBeVisible();
  await expect(page.getByRole('link', { name: /^Arvutusmäng/u })).toHaveCount(0);

  await switchOnForJanne(page);
  await navigateStable(page, '/janne');
  const door = page.getByRole('link', { name: /^Arvutusmäng/u });
  await expect(door).toBeVisible();
  await expect(door).toHaveAttribute('href', '/janne/arvutusmang');

  await navigateStable(page, '/janne/arvutusmang');
  await expect(page.getByRole('heading', { level: 1, name: 'Arvutusmäng' })).toBeVisible();
  await expect(page.locator('.kmg-world-name').first()).toHaveText('1. Marjamets');
  // Five worlds, only the first open; no duel tab on this map.
  await expect(page.locator('.kmg-world')).toHaveCount(5);
  await expect(page.locator('.kmg-world[data-open="true"]')).toHaveCount(1);
  await expect(page.locator('.kmg-tab')).toHaveText(['🗺️Kaart', '🏆Nädal', '🐾Mina']);
  await expect(page.getByRole('button', { name: '2. Mustikaretk (lukus)' })).toBeDisabled();

  await page.getByRole('button', { name: '1. Marjakorv' }).click();
  await expect(page.locator('.kmg-sheet-meta')).toContainText('8 ülesannet');
  await page.getByRole('button', { name: 'Alusta' }).click();
  for (let step = 1; step <= 8; step += 1) {
    await expect(page.locator('.kmg-count')).toHaveText(`${step - 1}/8`);
    await answerCurrent(page);
    await page.locator('.kmg-next').click();
  }
  await expect(page.locator('.kmg-result-title')).toHaveText('Tase läbitud!');
  await expect(page.locator('.kmg-gains')).toContainText('kogemuspunkti');
  await page.getByRole('button', { name: 'Tagasi kaardile' }).click();
  await expect(page.getByRole('button', { name: '2. Mustikaretk' })).toBeEnabled();

  // The book of facts shows sums, not the multiplication table.
  await page.getByRole('button', { name: /Mina/u }).click();
  await expect(page.getByRole('group', { name: 'Liitmine või lahutamine' })).toBeVisible();
  await expect(page.locator('.kmg-grid-table td[data-level="growing"]').first()).toBeVisible();
});
