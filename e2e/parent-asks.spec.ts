import { expect, test } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';

// KO 26.12: a tap on a notification opens the parent area at the item the
// child sent, ready to accept.
test('a notification opens the purchase it is about, and a refusal clears it', async ({ page }) => {
  let pending = [
    { id: 7, learner: 'kaspar', title: '30 min ekraaniaega', price: 20, purchasedAt: '2026-12-26T10:00:00.000Z' },
    { id: 8, learner: 'janne', title: 'Jäätis', price: 15, purchasedAt: '2026-12-26T10:05:00.000Z' }
  ];
  const answers: unknown[] = [];
  await page.route('**/api/parent/purchases', async (route) => {
    if (route.request().method() === 'GET') return route.fulfill({ json: { pending } });
    answers.push(route.request().postDataJSON());
    pending = pending.filter((item) => item.id !== 8);
    return route.fulfill({ json: { ok: true } });
  });
  await authenticateFamily(page);
  // Signed out, the notification's address survives the parent login.
  await navigateStable(page, '/vanem?otsus=p-8');
  const password = page.getByLabel('Sisesta parool');
  await password.click();
  await password.pressSequentially('e2e-parent-password');
  await page.getByRole('button', { name: 'Sisene' }).click();

  const card = page.getByRole('region', { name: 'Vajab sinu otsust' });
  const asked = card.locator('[data-asked]');
  await expect(asked).toHaveCount(1);
  await expect(asked).toContainText('Janne · Jäätis');
  await expect(asked).toBeInViewport();

  await asked.getByRole('button', { name: 'Lükka tagasi' }).click();
  await expect(page.getByText('Ost tagasi lükatud, laps sai tähed tagasi.')).toBeVisible();
  await expect(card.getByText('Jäätis')).toHaveCount(0);
  await expect(card.getByText('30 min ekraaniaega')).toBeVisible();
  expect(answers).toEqual([{ purchaseId: 8, action: 'reject' }]);

  // The other parent opens the same notification later.
  await page.goto('/vanem?otsus=p-8');
  await expect(card.getByText('Sellele on juba vastatud.')).toBeVisible();
});
