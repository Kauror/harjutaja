import { test, expect } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';

// "Jäta mind meelde" on both sign-in forms, and what a password manager needs
// to keep the two passwords apart.

const DAY = 60 * 60 * 24;

test('the family gate remembers the device only when asked', async ({ page, context }) => {
  await page.goto('/access');
  const password = page.getByLabel('Sisesta pere parool');
  const remember = page.getByRole('checkbox', { name: 'Jäta mind meelde' });
  const enter = page.getByRole('button', { name: 'Sisene' });
  await expect(remember).not.toBeChecked();
  await expect(password).toHaveAttribute('autocomplete', 'current-password');
  await expect(page.locator('input[autocomplete="username"]')).toHaveValue('pere');
  await expect(async () => {
    await password.fill('');
    await password.pressSequentially('e2e-family-passphrase');
    await expect(enter).toBeEnabled({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  await remember.check();
  await enter.click();
  await expect(page.getByRole('link', { name: 'Kaspar', exact: true })).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === 'app_access');
  expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(170 * DAY);
});

test('the parent area remembers this device, and "Välju" still signs out', async ({ page, context }) => {
  await authenticateFamily(page);
  await navigateStable(page, '/vanem');
  const password = page.getByLabel('Sisesta parool');
  const remember = page.getByRole('checkbox', { name: 'Jäta mind meelde' });
  await expect(remember).not.toBeChecked();
  await expect(page.locator('input[autocomplete="username"]')).toHaveValue('vanem');
  await password.fill('e2e-parent-password');
  await remember.check();
  await page.getByRole('button', { name: 'Sisene' }).click();
  await expect(page.getByRole('button', { name: 'Välju' }).first()).toBeVisible();
  const cookie = (await context.cookies()).find((c) => c.name === 'parent_session');
  expect(cookie!.expires - Date.now() / 1000).toBeGreaterThan(170 * DAY);

  await page.getByRole('button', { name: 'Välju' }).first().click();
  await expect(password).toBeVisible();
});
