import { expect, test } from '../e2e/test';
import {
  assertVisiblePageContract,
  authenticateFamilyWithCatalogue,
  gotoStable,
  recordRuntimeProblems
} from './helpers';

const ROUTES = [
  { name: 'home', path: '/', visible: /Lapsevanema ala/ },
  { name: 'Kaspar dashboard', path: '/kaspar', visible: /Harjutused/ },
  { name: 'Janne dashboard', path: '/janne', visible: /Harjutused/ },
  { name: 'history', path: '/history?child=kaspar', visible: /Minu ajalugu/ },
  { name: 'offline fallback', path: '/offline', visible: /Võrguühendus puudub/ },
  { name: 'Kaspar shop', path: '/kaspar/pood', visible: /Pood/ },
  { name: 'Janne shop', path: '/janne/pood', visible: /Pood/ },
  { name: 'Kaspar reading runner', path: '/kaspar/lugemine', visible: /Lugemine|Harjutus/ },
  { name: 'Janne picture-word runner', path: '/janne/lugemine/pilt-ja-sona', visible: /Pilt ja sõna|Harjutus/ },
  { name: 'Janne first-sound runner', path: '/janne/lugemine/esimene-haalik', visible: /Esimene häälik|Harjutus/ },
  { name: 'Kaspar English vocabulary', path: '/kaspar/inglise-keel', visible: /Inglise keel/ },
  { name: 'Kaspar English sprint', path: '/kaspar/inglise-keel/sprint', visible: /Sprint/ },
  { name: 'Kaspar science entry', path: '/kaspar/loodusopetus', visible: /Loodusõpetus/ }
] as const;

for (const route of ROUTES) {
  test(`${route.name} satisfies the visible route contract`, async ({ page }) => {
    await authenticateFamilyWithCatalogue(page);
    const runtimeProblems = recordRuntimeProblems(page);
    const response = await gotoStable(page, route.path);

    expect(response?.status() ?? 200).toBeLessThan(400);
    await expect(page.getByText(route.visible).first()).toBeVisible();
    await assertVisiblePageContract(page);
    expect(runtimeProblems).toEqual([]);
  });
}

for (const redirect of [
  { from: '/stats', to: /\/history$/ },
  { from: '/janne/lugemine', to: /\/janne$/ }
]) {
  test(`${redirect.from} redirects to its supported screen`, async ({ page }) => {
    await authenticateFamilyWithCatalogue(page);
    await gotoStable(page, redirect.from, 'load');
    await expect(page).toHaveURL(redirect.to);
    await assertVisiblePageContract(page);
  });
}
