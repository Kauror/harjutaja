import { expect, test } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';

// Perceived lightness of what is behind the page, 0 (black) to 1 (white).
const pageLightness = () => {
  const [r, g, b] = (getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
};

test('the switch turns the whole app dark, the device remembers it, and paper stays light', async ({ page }) => {
  await authenticateFamily(page);
  const html = page.locator('html');
  const dark = page.getByRole('button', { name: 'Tume režiim' });
  const light = page.getByRole('button', { name: 'Hele režiim' });

  // Light until someone chooses otherwise.
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(html).not.toHaveAttribute('data-theme');

  await dark.click();
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111726');

  // Set by the script in <head>, so already dark before the page is drawn.
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => {
      (window as unknown as { themeAtStart?: string }).themeAtStart ??= document.documentElement.dataset.theme ?? 'light';
    });
  });
  await navigateStable(page, '/janne');
  expect(await page.evaluate(() => (window as unknown as { themeAtStart?: string }).themeAtStart)).toBe('dark');
  await expect(dark).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(pageLightness)).toBeLessThan(0.15);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#111726');

  // Each half of the switch is at least 44 px tall with its bleed.
  const target = await dark.evaluate((node) => node.getBoundingClientRect().height - 2 * parseFloat(getComputedStyle(node, '::after').top));
  expect(target).toBeGreaterThanOrEqual(44);

  // Printing in dark mode does not print the dark colours.
  await page.emulateMedia({ media: 'print' });
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--c-white').trim())).toMatch(/^#fff/);
  await page.emulateMedia({ media: null });

  // Back on the home page: yesterday's recap may open over a child's page
  // (parent-peek.spec.ts, on the same server, gives both children a star).
  await navigateStable(page, '/');
  await light.click();
  await expect(html).not.toHaveAttribute('data-theme');
  await page.reload();
  await expect(light).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1E9BF0');
});
