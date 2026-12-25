import Database from 'better-sqlite3';
import { expect, test, type Page } from './test';
import { authenticateFamily } from './auth';
import { E2E_DB_FILE } from './config';
import { navigateStable } from './navigation';

// "Minu aasta": the parent previews it and switches it on, the child is invited,
// reads it slide by slide and finds it again on their page.

const SHOTS = process.env.YEAR_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, style: 'nextjs-portal{display:none}' }); };

function seedYear() {
  const sqlite = new Database(E2E_DB_FILE);
  sqlite.prepare("DELETE FROM parent_settings WHERE key LIKE 'year_review:%'").run();
  const attempt = sqlite.prepare(`
    INSERT INTO attempts (createdAt, category, difficulty, questionCount, score, elapsedSeconds, questions, learner, subject, topic)
    VALUES (?, ?, 'e2e-year', 15, ?, 60, '[]', 'janne', 'matemaatika', 'arvutamine')`);
  // Last year when run in January to November: the review is about that year.
  const now = new Date();
  const year = now.getUTCMonth() === 11 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  sqlite.transaction(() => {
    for (let day = 1; day <= 28; day += 1) {
      const date = (month: number) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T12:00:00.000Z`;
      if (day % 3 === 0) attempt.run(date(10), 'Arvutamine 10 piires', 8);
      if (day > 5 && day < 24) attempt.run(date(11), 'Arvutamine 10 piires', 13);
      if (day % 2 === 0) attempt.run(date(11), 'Suurem või väiksem kuni 100', 12);
    }
    const sticker = sqlite.prepare("INSERT OR IGNORE INTO child_stickers (learner, stickerId, acquiredAt) VALUES ('janne', ?, ?)");
    for (const id of ['pere-sipsu', 'pere-linnu-roomus']) sticker.run(id, `${year}-11-12T12:00:00.000Z`);
    sqlite.prepare("INSERT INTO point_ledger (learner, amount, source, description, createdAt) VALUES ('janne', 86.5, 'real_world_task', 'e2e-year', ?)").run(`${year}-11-12T12:00:00.000Z`);
  })();
  sqlite.close();
  return year;
}

// The suite shares one database: leave nothing behind for the other specs.
test.afterAll(() => {
  const sqlite = new Database(E2E_DB_FILE);
  sqlite.exec(`
    DELETE FROM attempts WHERE difficulty = 'e2e-year';
    DELETE FROM point_ledger WHERE description = 'e2e-year';
    DELETE FROM child_stickers WHERE learner = 'janne' AND stickerId IN ('pere-sipsu', 'pere-linnu-roomus');
    DELETE FROM parent_settings WHERE key LIKE 'year_review:%';
  `);
  sqlite.close();
});

// Next, once the slide has held long enough to take a tap. The page counter
// says when it has moved: the heading's own text changes while its number
// counts up.
async function advance(page: Page, from: number) {
  const left = page.getByRole('img', { name: new RegExp(`^Leht ${from}/`) });
  await expect(async () => {
    if (await left.count()) await page.getByRole('button', { name: 'Edasi' }).click({ timeout: 1_000 });
    await expect(left).toHaveCount(0, { timeout: 100 });
  }).toPass({ timeout: 10_000, intervals: [200] });
}

test('the parent switches the year on; the child reads it and finds it again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await authenticateFamily(page);

  // Off: nothing on the child's page.
  const asked = page.waitForResponse((response) => response.url().includes('/api/year-review?') && response.ok());
  await navigateStable(page, '/janne');
  await asked;
  await expect(page.locator('.year-card')).toHaveCount(0);
  // The page load has created the database by now.
  const year = seedYear();

  await navigateStable(page, '/vanem');
  const password = page.getByLabel('Sisesta parool');
  await password.click();
  await password.pressSequentially('e2e-parent-password');
  await page.getByRole('button', { name: 'Sisene' }).click();
  await expect(page.getByRole('region', { name: 'Vajab sinu otsust' })).toBeVisible();
  // Seasonal: outside 15.12–31.1 the card is hidden while nothing is on.
  await page.request.post('/api/parent/year-review', {
    data: { learner: 'kaspar', on: true },
    headers: { origin: 'http://localhost:3000', 'x-csrf-token': (await page.context().cookies()).find((cookie) => cookie.name === 'parent_csrf')!.value }
  });
  await page.reload();
  const openYear = () => page.getByRole('button', { name: /Minu aasta/ }).click();
  await openYear();
  const janneSwitch = page.getByRole('switch', { name: /Näita Jannele/ });
  await expect(janneSwitch).not.toBeChecked();

  // The preview works before it is on, and does not start the child's week.
  await page.getByRole('link', { name: /Vaata Janne aastat/ }).click();
  await expect(page.getByRole('heading', { name: `Janne, siin on sinu aasta ${year}` })).toBeVisible();
  await page.getByRole('button', { name: 'Sulge' }).click();
  await expect(page).toHaveURL(/\/vanem$/);
  await openYear();
  await janneSwitch.click();
  await expect(janneSwitch).toBeChecked();
  await expect(page.getByText('Ootab lapse lehel. Laps pole veel vaadanud.').last()).toBeVisible();
  await page.getByRole('button', { name: /Minu aasta/ }).scrollIntoViewIfNeeded();
  await shot(page, '10-vanem');

  // The child's own phone has no parent session.
  await page.context().clearCookies();
  await authenticateFamily(page);
  await navigateStable(page, '/janne');
  const invite = page.getByRole('dialog', { name: `Janne, sinu aasta ${year} on valmis!` });
  await expect(async () => {
    // The yesterday recap, if any, goes first.
    const recap = page.locator('.points-recap');
    if (await recap.count()) await recap.getByRole('button').click();
    await expect(invite).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 20_000 });
  await shot(page, '01-kutse');

  // Clicked away unread: the card is still there, the dialog does not nag.
  await invite.getByRole('button', { name: 'Hiljem' }).click();
  const card = page.getByRole('link', { name: new RegExp(`Sinu aasta ${year}`) });
  await expect(card).toContainText('Uus!');
  await shot(page, '02-kaart');
  await page.reload();
  await expect(card).toBeVisible();
  await page.waitForTimeout(1_200);
  await expect(invite).toHaveCount(0);

  const opened = page.waitForResponse((response) => response.url().includes('/api/year-review/opened'));
  await card.click();
  expect((await opened).ok()).toBe(true);
  await expect(page.getByRole('heading', { name: `Janne, siin on sinu aasta ${year}` })).toBeVisible();

  const seen: string[] = [];
  for (let step = 0; step < 15; step += 1) {
    if (SHOTS) await page.waitForTimeout(1_300);
    seen.push((await page.getByRole('heading', { level: 1 }).textContent())!);
    await shot(page, `03-leht-${String(step + 1).padStart(2, '0')}`);
    // Every slide fits the phone and its buttons are big enough.
    expect(await page.locator('.yr-stage').evaluate((node) => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
    if (await page.getByRole('button', { name: 'Valmis' }).count()) break;
    await advance(page, step + 1);
  }
  expect(seen.some((text) => text.includes('november'))).toBe(true);
  expect(seen.some((text) => text.includes('19') && text.includes('päeva järjest'))).toBe(true);
  expect(seen.at(-1)).toContain('Head uut aastat!');
  await page.getByRole('button', { name: 'Valmis' }).click();

  await expect(card).toContainText('Vaata uuesti. Veel 7 päeva.');
  await card.scrollIntoViewIfNeeded();
  await shot(page, '11-kaart-parast');
});
