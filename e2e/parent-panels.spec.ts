import { expect, test, type Page } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';

// PAR-10: the parent area used to send 11 requests on open and all 11 again
// after every change. Each panel now loads its own data when its section is
// first shown, so opening Täna asks only for what is on screen: the
// approvals (dashboard, held rewards, task reviews), the Kaardimäng play
// card (the open competition), the children's day (today) and the month's
// trophy line (monthly prize).

const ON_OPEN = [
  // Browser errors on the phones in the last 7 days (audit 19.12), shown only when any.
  '/api/parent/client-errors',
  // Sets a child is about to finish ("Sisu hakkab otsa saama", 19.12), shown only when any.
  '/api/parent/content-runway',
  '/api/parent/dashboard',
  // Täna asks to bind this device to a child until it is bound.
  '/api/parent/device-binding',
  // The approvals card also lists handed-in English unit tests (kontrolltööd).
  '/api/parent/english-unit-tests',
  '/api/parent/held-rewards',
  '/api/parent/kaardimang/competition',
  '/api/parent/monthly-prize',
  // The Henrik and Eneli Punktid buttons show how many games wait for each (19.12).
  '/api/parent/punktid/waiting',
  '/api/parent/purchases',
  '/api/parent/task-reviews',
  // A failed automatic EduPage timetable check is shown on Today (5.12).
  '/api/parent/timetable-sync',
  '/api/parent/today',
  '/api/parent/year-review'
];

function recordParentReads(page: Page) {
  const paths: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname.startsWith('/api/parent/')) paths.push(url.pathname);
  });
  return paths;
}

test('opening the parent area loads only the visible panels', async ({ page }) => {
  await authenticateFamily(page);
  await navigateStable(page, '/vanem');
  const reads = recordParentReads(page);
  const password = page.getByLabel('Sisesta parool');
  await password.click();
  await password.pressSequentially('e2e-parent-password');
  const loaded = Promise.all(ON_OPEN.map((path) => page.waitForResponse((response) => response.url().endsWith(path) && response.ok())));
  await page.getByRole('button', { name: 'Sisene' }).click();
  await loaded;
  await expect(page.getByRole('region', { name: 'Vajab sinu otsust' })).toBeVisible();
  await page.waitForTimeout(500);

  expect([...new Set(reads)].sort()).toEqual(ON_OPEN);
  expect(reads.filter((path) => path === '/api/parent/dashboard')).toHaveLength(1);

  // Eneli and Henrik play the map game straight from the front page.
  const mapGame = page.getByRole('region', { name: /Kaardimäng/ });
  await expect(mapGame.getByRole('link', { name: /Mängi Enelina/ })).toHaveAttribute('href', '/vanem/kaardimang/eneli');
  await expect(mapGame.getByRole('link', { name: /Mängi Henrikina/ })).toHaveAttribute('href', '/vanem/kaardimang/henrik');

  // The Punktid buttons are one line, the same size as the map game's (KO 20.12), and small (KO 25.12).
  const points = page.getByRole('region', { name: 'Punktid' });
  await expect(points.getByRole('link', { name: /^Eneli/ })).toBeVisible();
  const boxes = await Promise.all([mapGame, points].map((card) => card.locator('.pv-game-link').evaluateAll((links) => links.map((link) => {
    const box = link.getBoundingClientRect();
    return { width: Math.round(box.width), height: Math.round(box.height) };
  }))));
  expect(boxes.flat()).toHaveLength(4);
  for (const box of boxes.flat()) expect(box).toEqual(boxes[0][0]);
  expect(boxes[0][0].height).toBeLessThan(44);
  // Small to look at, still a full touch target: the bleed makes up the rest.
  const bleed = await points.locator('.pv-game-link').first().evaluate((link) => parseFloat(getComputedStyle(link, '::after').height));
  expect(bleed).toBeGreaterThanOrEqual(44);

  // A closed section loads when opened: "Tähed ja karikad" reads the freezes.
  const freezeLoaded = page.waitForResponse((response) => response.url().endsWith('/api/parent/streak-freeze') && response.ok());
  await page.getByRole('button', { name: /^Tähed ja karikad/ }).click();
  await freezeLoaded;

  // Halda → Pood loads the shop only once its tab is picked.
  await page.getByRole('link', { name: 'Halda' }).click();
  await expect(page.getByRole('heading', { name: 'Halda' })).toBeVisible();
  const shopLoaded = page.waitForResponse((response) => response.url().endsWith('/api/parent/store') && response.ok());
  await page.getByRole('button', { name: 'Pood', exact: true }).click();
  await shopLoaded;
  await expect(page.getByRole('region', { name: 'Poe esemed' })).toBeVisible();

  // The children's purchases are a closed row (KO 26.12).
  const purchases = page.getByRole('region', { name: 'Ostud' });
  await expect(purchases.locator('.stock-list')).toBeHidden();
  await purchases.locator('summary').click();
  await expect(purchases.locator('.stock-list')).toBeVisible();
});

// The parent area's sections look like Täna: a long section shows its topics
// as closed rows, and what is typed in one survives closing it (26.12).
test('a prize topic opens on tap and keeps a half-typed number', async ({ page }) => {
  await authenticateFamily(page);
  await navigateStable(page, '/vanem/seaded');
  const password = page.getByLabel('Sisesta parool');
  await password.click();
  await password.pressSequentially('e2e-parent-password');
  await page.getByRole('button', { name: 'Sisene' }).click();
  await page.getByRole('button', { name: /^Tähed ja auhinnad/ }).click();
  const topic = page.locator('.pv-fold > summary', { hasText: 'Kuu võistlus' });
  const prize = page.getByLabel('Auhind võitjale (tähti)');
  await expect(topic).toContainText('Võitjale');
  await expect(prize).toBeHidden();
  await topic.click();
  await prize.fill('17');
  await topic.click();
  await expect(prize).toBeHidden();
  await topic.click();
  await expect(prize).toHaveValue('17');
});

// KO 25.12: the lists start the day empty and grow as the child does things.
test('Täna lists only what each child has done', async ({ page }) => {
  const row = (name: string, state = 'todo', meta = '') => ({ name, state, meta });
  const child = (learner: string, exercises: unknown, tasks: unknown) => ({ learner, balance: 1, exercises, tasks, left: ['Pese hambad'] });
  await page.route('**/api/parent/today', (route) => route.fulfill({ json: {
    date: '2026-12-25',
    children: {
      kaspar: child('kaspar', { done: 1, total: 2, rows: [row('Korrutusmäng', 'done', '3×'), row('Loe ja vasta')] }, { done: 0, total: 2, rows: [row('Nõudepesumasin', 'wait', 'ootab sind'), row('Pese hambad')] }),
      janne: child('janne', { done: 0, total: 1, rows: [row('English')] }, { done: 0, total: 0, rows: [] })
    }
  } }));
  await authenticateFamily(page);
  await navigateStable(page, '/vanem');
  const password = page.getByLabel('Sisesta parool');
  await password.click();
  await password.pressSequentially('e2e-parent-password');
  await page.getByRole('button', { name: 'Sisene' }).click();

  const kaspar = page.getByRole('region', { name: 'Kaspar täna' });
  await expect(kaspar.getByRole('listitem')).toHaveText(['Korrutusmäng3×', 'Nõudepesumasinootab sind']);
  await expect(kaspar.getByText('1/2')).toBeVisible();
  await expect(kaspar.getByText('Veel pole midagi tehtud')).toHaveCount(0);

  // Nothing done says so, once: a list with nothing planned stays quiet.
  const janne = page.getByRole('region', { name: 'Janne täna' });
  await expect(janne.getByRole('listitem')).toHaveCount(0);
  await expect(janne.getByText('Veel pole midagi tehtud')).toHaveCount(1);
});
