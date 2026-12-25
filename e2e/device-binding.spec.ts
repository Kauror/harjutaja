import { expect, test, type Page } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';

// Henrik 21.11: on a phone bound to Kaspar, tapping Janne's card on the home page
// still opened Janne's page (an in-app tap is a background fetch, which was
// not redirected), and the parent could not see which phones were bound.

async function openDevicePanel(page: Page) {
  await navigateStable(page, '/vanem/seaded');
  const password = page.getByLabel('Sisesta parool');
  if (await password.isVisible().catch(() => false)) {
    await password.click();
    await password.pressSequentially('e2e-parent-password');
    await page.getByRole('button', { name: 'Sisene' }).click();
  }
  const section = page.getByRole('button', { name: /^See seade/ });
  // Server-rendered: a click before hydration does nothing.
  await expect(async () => {
    if (await section.getAttribute('aria-expanded') !== 'true') await section.click();
    await expect(section).toHaveAttribute('aria-expanded', 'true', { timeout: 1_000 });
  }).toPass();
}

test('a phone bound to Kaspar stops at Janne, a parent can switch it, and the parent sees it in the list', async ({ page }) => {
  await authenticateFamily(page);
  await openDevicePanel(page);
  await page.getByRole('button', { name: 'Kaspari telefon' }).click();
  const list = page.locator('.device-binding-list');
  await expect(list).toContainText('Kaspari seade');
  await expect(list).toContainText('(see seade)');
  await expect(list).toContainText(/Kaspar ✓ \d/);

  // A child's phone has no parent session: sign the parent out (the binding stays).
  await page.context().clearCookies({ name: 'parent_session' });
  await page.context().clearCookies({ name: 'harjutaja_peek' });
  await navigateStable(page, '/');
  await page.getByRole('link', { name: 'Janne', exact: true }).click();
  // Not straight into Kaspar's page: a stop page says whose device this is.
  await expect(page).toHaveURL(/\/vale-seade\?laps=janne$/, { timeout: 20_000 });
  await expect(page.getByRole('heading', { name: 'See on Kaspari seade' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ma olen Kaspar →' })).toHaveAttribute('href', '/kaspar');

  // A wrong parent password changes nothing; the right one hands the device to Janne.
  await page.getByRole('button', { name: 'Vaheta seadet (vanema parool)' }).click();
  const password = page.getByLabel('Vanema parool');
  await password.fill('vale-parool');
  await page.getByRole('button', { name: 'Seo see seade lapsele Janne' }).click();
  await expect(page.getByText('Vale parool.')).toBeVisible();
  await password.fill('e2e-parent-password');
  await page.getByRole('button', { name: 'Seo see seade lapsele Janne' }).click();
  await expect(page).toHaveURL(/\/janne$/, { timeout: 20_000 });
  // and now Kaspar's page is the one that stops.
  await page.goto('/kaspar');
  await expect(page).toHaveURL(/\/vale-seade\?laps=kaspar$/);
  await expect(page.getByRole('heading', { name: 'See on Janne seade' })).toBeVisible();

  // Removing it from the list ends the binding.
  await openDevicePanel(page);
  const thisRow = list.locator('li', { hasText: '(see seade)' });
  await thisRow.getByRole('button', { name: /^Eemalda/ }).click();
  await expect(list.locator('li', { hasText: '(see seade)' })).toHaveCount(0);
  await expect(page.locator('.device-binding-card')).toContainText('See seade praegu: Sidumata');
});

// Henrik 17.12: notifications are switched on per device under "See seade". What
// the device will get follows its binding.
test('the notifications switch says what this device will get', async ({ page }) => {
  await authenticateFamily(page);
  await openDevicePanel(page);
  const panel = page.locator('.push-panel');
  await page.getByRole('button', { name: 'Janne telefon' }).click();
  await expect(panel).toContainText('Teavitused selles seadmes');
  await expect(panel).toContainText('Janne saab kell 17 meeldetuletuse');
  await page.getByRole('button', { name: 'Vanema seade' }).click();
  await expect(panel).toContainText('vajab sinu kinnitust');
  if (process.env.PUSH_SCREENSHOT) await page.locator('.device-binding-card').screenshot({ path: process.env.PUSH_SCREENSHOT });
  await page.getByRole('button', { name: 'Eemalda sidumine' }).click();
  await expect(panel).toContainText('Seo see seade enne');
});
