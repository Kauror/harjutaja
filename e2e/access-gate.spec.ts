import { test, expect } from './test';

// The family PIN gate is the entry point for every child/parent surface. These
// checks prove the server boots, middleware redirects unauthenticated traffic,
// and the access API round-trip works in a real browser.

test('an unauthenticated visit is redirected to the PIN gate', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/access$/);
  // The gate deliberately shows no wording: a lock, a box and an arrow. The
  // heading stays in the accessibility tree but must not be drawn, so it is
  // measured rather than read — sr-only text still counts as textContent.
  const heading = page.getByRole('heading', { name: 'Sisesta pere parool' });
  await expect(heading).toBeAttached();
  const headingBox = await heading.boundingBox();
  expect(headingBox?.width ?? 0).toBeLessThanOrEqual(1);
  expect(headingBox?.height ?? 0).toBeLessThanOrEqual(1);

  await expect(page.getByLabel('Sisesta pere parool')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sisene' })).toBeVisible();
});

test('a protected child route also redirects to the PIN gate', async ({ page }) => {
  await page.goto('/kaspar');
  await expect(page).toHaveURL(/\/access$/);
});

test('a wrong PIN shows an error and stays on the gate', async ({ page }) => {
  await page.goto('/access');
  // WebKit occasionally reports fill() complete before React has processed the
  // controlled input's input events. Real keystrokes exercise the same path a
  // child uses and make the enabled-state assertion cross-browser reliable.
  const pin = page.getByLabel('Sisesta pere parool');
  await pin.click();
  await pin.pressSequentially('0000');
  await expect(page.getByRole('button', { name: 'Sisene' })).toBeEnabled();
  await page.getByRole('button', { name: 'Sisene' }).click();
  await expect(page.locator('.error')).toBeVisible();
  await expect(page).toHaveURL(/\/access$/);
});

test('an exercise opened right after signing in waits for the catalogue and starts', async ({ page }) => {
  await page.goto('/access');
  const response = await page.request.post('/api/access', { data: { pin: 'e2e-family-passphrase' }, headers: { origin: new URL(page.url()).origin } });
  expect(response.ok()).toBe(true);
  // No page has synced on this device yet.
  await page.goto('/kaspar/inglise-keel/sprint');
  await expect(page.getByRole('button', { name: /Alusta/ })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('heading', { name: 'Sprint on peatatud' })).toHaveCount(0);
});

test('an address that leads nowhere says so in Estonian and leads home', async ({ page }) => {
  await page.goto('/access');
  await page.request.post('/api/access', { data: { pin: 'e2e-family-passphrase' }, headers: { origin: new URL(page.url()).origin } });
  const response = await page.goto('/seda-lehte-ei-ole');
  expect(response?.status()).toBe(404);
  await expect(page.getByRole('heading', { name: 'Seda lehte ei ole' })).toBeVisible();
  await page.getByRole('link', { name: 'Tagasi avalehele' }).click();
  await expect(page).toHaveURL(/\/$/);
});
