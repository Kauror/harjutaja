import { expect, test, type Page } from './test';
import { authenticateFamily } from './auth';
import { navigateStable } from './navigation';
import type { DashboardResponse, GameView } from '../src/lib/punktid/api';

// Punktid (parent-only while tested): a parent challenges from the dashboard,
// and the board fills a phone screen under one slim bar. A tap puts a preview
// dot, a second tap on it places it (no "Pane" button). Set PUNKTID_SHOTS=1 to
// keep phone and tablet screenshots in test-results/punktid-shots.

async function signInAsParent(page: Page) {
  await navigateStable(page, '/vanem');
  const password = page.getByLabel('Sisesta parool');
  if (await password.count() > 0) {
    await password.click();
    await password.pressSequentially('e2e-parent-password');
    await page.getByRole('button', { name: 'Sisene' }).click();
  }
  await expect(page.getByRole('link', { name: /^Henrik\b/ })).toBeVisible({ timeout: 30_000 });
}

async function parentHeaders(page: Page) {
  const cookies = await page.context().cookies();
  const token = cookies.find((cookie) => cookie.name === 'parent_csrf')?.value ?? '';
  return { 'content-type': 'application/json', origin: new URL(page.url()).origin, 'x-csrf-token': decodeURIComponent(token) };
}

let counter = 0;
const actionId = () => `e2e-punktid-${Date.now()}-${++counter}`;

async function move(page: Page, seat: string, game: GameView, x: number, y: number) {
  const response = await page.request.post(`/api/parent/punktid/games/${game.id}/moves?seat=${seat}`, {
    data: { move: { kind: 'dot', x, y }, moveCount: game.moveCount, actionId: actionId() },
    headers: await parentHeaders(page)
  });
  expect(response.status()).toBe(200);
  return ((await response.json()) as { game: GameView }).game;
}

// Ends any game Henrik still has running (the run shares one database).
async function clearRunning(page: Page) {
  const dashboard = await (await page.request.get('/api/parent/punktid?seat=henrik')).json() as DashboardResponse;
  for (const game of dashboard.running) {
    await page.request.post(`/api/parent/punktid/games/${game.id}/moves?seat=henrik`, {
      data: { move: { kind: 'surrender' }, moveCount: game.moveCount, actionId: actionId() },
      headers: await parentHeaders(page)
    });
  }
}

// Screen position of a board point, read from the SVG's own viewBox.
async function pointOnScreen(page: Page, x: number, y: number) {
  return page.locator('svg.pk-board').evaluate((svg, point) => {
    const box = (svg as SVGSVGElement).viewBox.baseVal;
    const rect = svg.getBoundingClientRect();
    return { x: rect.left + ((point.x - box.x) / box.width) * rect.width, y: rect.top + ((point.y - box.y) / box.height) * rect.height };
  }, { x, y });
}

// The front page's tab of an opponent.
const tab = (page: Page, name: string) => page.getByRole('navigation', { name: 'Kellega mängid' }).getByRole('button', { name: new RegExp(`^${name}`) });

async function shot(page: Page, name: string) {
  if (process.env.PUNKTID_SHOTS) await page.screenshot({ path: `test-results/punktid-shots/${name}.png` });
}

// The page shows the new seat at once, but its address follows only when the
// router has fetched the page for it. Leaving before that cancels the fetch,
// which WebKit reports as an uncaught "Load failed" (main, 25.12.2026).
async function pickSeat(page: Page, seat: string) {
  await page.getByLabel('Kelle kohal mängid').selectOption(seat);
  await expect(page).toHaveURL(new RegExp(`[?&]seat=${seat}(?:&|$)`));
}

test('a parent challenges, the board fills the phone, and a double tap places a dot', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await authenticateFamily(page);
  await signInAsParent(page);
  await clearRunning(page);
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1E9BF0');

  await navigateStable(page, '/vanem/punktid?seat=henrik');
  // Dark to the very top: black status-bar colour and document (KO 19.12),
  // only on Punktid.
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#000000');
  expect(await page.evaluate(() => [getComputedStyle(document.documentElement).backgroundColor, getComputedStyle(document.body).backgroundColor])).toEqual(['rgb(0, 0, 0)', 'rgb(0, 0, 0)']);
  expect(await page.locator('meta[name="viewport"]').getAttribute('content')).toContain('viewport-fit=cover');
  await tab(page, 'Kaspar').click();
  await expect(page.getByText('Uus mäng Kaspariga')).toBeVisible();
  await shot(page, 'phone-0-list');
  // One tap starts a game with the last rules used (KO 19.12).
  await page.getByRole('button', { name: 'Alusta' }).click();
  await page.waitForURL(/\/vanem\/punktid\/pk_/);
  const gameId = new URL(page.url()).pathname.split('/').pop()!;

  // Kaspar's colour is now locked for Henrik: the two of a game never share one (KO 19.12).
  await page.getByRole('link', { name: 'Tagasi Punktide lehele' }).click();
  const colour = page.getByRole('button', { name: /^Värv: / });
  await colour.click();
  const takenSwatch = page.getByRole('radio', { name: /, kasutab Kaspar$/ });
  await expect(takenSwatch).toHaveAttribute('aria-disabled', 'true');
  await takenSwatch.click({ force: true });
  await expect(page.getByRole('status').filter({ hasText: 'Kaspari oma' })).toBeVisible();
  await shot(page, 'phone-0b-taken-colour');
  // A free colour is taken at once and the colours close again.
  const before0 = await colour.getAttribute('aria-label');
  await page.locator('.pk-swatch:not([aria-disabled]):not([aria-checked=true])').first().click();
  await expect(page.getByRole('radiogroup', { name: 'Täppide värv' })).toHaveCount(0);
  await expect(colour).not.toHaveAttribute('aria-label', before0!);
  await navigateStable(page, `/vanem/punktid/${gameId}?seat=henrik`);

  // Kaspar (moves first) rings Henrik's dot; the capture is shaded on the board.
  let game = ((await (await page.request.get(`/api/parent/punktid/games/${gameId}?seat=henrik`)).json()) as { game: GameView }).game;
  const kaspar: Array<[number, number]> = [[22, 21], [21, 22], [22, 23], [23, 22], [25, 20], [26, 21]];
  const henrik: Array<[number, number]> = [[22, 22], [28, 26], [29, 27], [24, 24], [27, 22]];
  for (let i = 0; i < kaspar.length; i += 1) {
    game = await move(page, 'kaspar', game, ...kaspar[i]);
    if (i < henrik.length) game = await move(page, 'henrik', game, ...henrik[i]);
  }
  game = await move(page, 'henrik', game, 25, 24);
  game = await move(page, 'kaspar', game, 24, 21);
  expect(game.scores).toEqual([1, 0]);
  expect(game.turn).toBe(1);

  // The front page opens on the game that waits for you, its board behind the score.
  await navigateStable(page, '/vanem/punktid?seat=henrik');
  const top = page.getByRole('region', { name: 'Mäng Kaspariga' });
  await expect(top).toContainText('Sinu kord');
  await expect(top).toContainText('Henrik 0, Kaspar 1');
  await expect(top.locator('.pk-area')).toHaveCount(1);
  await expect(top.locator('.pk-dead')).toHaveCount(1);
  await shot(page, 'phone-0c-front');
  await top.getByRole('link', { name: 'Mängi' }).click();
  await page.waitForURL(new RegExp(`/vanem/punktid/${gameId}`));

  const board = page.locator('svg.pk-board');
  await expect(board).toBeVisible();
  await expect(page.locator('.pk-area')).toHaveCount(1);

  // The board fills the screen under the bar: no framed window.
  const boardBox = (await board.boundingBox())!;
  const barBox = (await page.locator('.pk-bar').boundingBox())!;
  expect(boardBox.width).toBeGreaterThanOrEqual(388);
  expect(boardBox.height).toBeGreaterThanOrEqual(844 - barBox.height - 4);
  expect(barBox.height).toBeLessThanOrEqual(46);
  expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBeLessThanOrEqual(0);

  // Bar look C: back and a white flag at the edges, the score centred; no
  // Pass, Pane or Viimane käik buttons.
  await expect(page.getByRole('button', { name: 'Pass' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pane' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Viimane käik' })).toHaveCount(0);
  const flag = page.locator('.pk-bar').getByRole('button', { name: 'Lõpeta mäng' });
  await expect(flag).toBeVisible();
  expect(await flag.evaluate((node) => getComputedStyle(node).color)).toBe('rgb(232, 234, 240)');
  const pill = (await page.locator('.pk-score-pill').boundingBox())!;
  expect(Math.abs(pill.x + pill.width / 2 - 195)).toBeLessThanOrEqual(2);
  await expect(page.locator('.pk-chip-score[data-turn=true]')).toHaveAttribute('aria-label', /^Henrik \(sina\): 0, käik$/);
  // Small icons, each with a 44 px target through its transparent bleed.
  for (const button of await page.locator('.pk-bar .pk-icon').all()) {
    const box = (await button.boundingBox())!;
    const bleed = await button.evaluate((node) => -parseFloat(getComputedStyle(node, '::after').top));
    expect(box.height + 2 * bleed).toBeGreaterThanOrEqual(44);
    expect(box.width + 2 * bleed).toBeGreaterThanOrEqual(44);
  }
  await shot(page, 'phone-1-board');

  // First tap: a preview, nothing sent.
  const target = await pointOnScreen(page, 23, 24);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator('.pk-preview')).toHaveCount(1);
  // A tap on a taken point takes the preview away; tapping again brings it back.
  const taken = await pointOnScreen(page, 22, 23);
  await page.mouse.click(taken.x, taken.y);
  await expect(page.locator('.pk-preview')).toHaveCount(0);
  await page.mouse.click(target.x, target.y);
  await expect(page.locator('.pk-preview')).toHaveCount(1);
  // No turn or tap hints over the board (KO 19.12).
  await expect(page.locator('.pk-status')).toHaveCount(0);
  await shot(page, 'phone-2-preview');
  const before = ((await (await page.request.get(`/api/parent/punktid/games/${gameId}?seat=henrik`)).json()) as { game: GameView }).game;
  expect(before.moveCount).toBe(game.moveCount);

  // Second tap on the same point places it.
  await page.mouse.click(target.x, target.y);
  await expect(page.locator('.pk-preview')).toHaveCount(0);
  await expect(page.locator('.pk-status')).toHaveCount(0);
  await expect(page.locator('.pk-chip-score[data-turn=true]')).toHaveAttribute('aria-label', /^Kaspar: 1, käik$/);
  const after = ((await (await page.request.get(`/api/parent/punktid/games/${gameId}?seat=henrik`)).json()) as { game: GameView }).game;
  expect(after.moveCount).toBe(game.moveCount + 1);
  expect(after.cells[24 * after.size + 23]).toBe('b');
  await shot(page, 'phone-3-placed');

  // The flag always asks first; "no" keeps the game going.
  await flag.click();
  const ask = page.getByRole('alertdialog', { name: 'Mängu lõpetamine' });
  await expect(ask).toBeVisible();
  await expect(ask).toContainText('Kas tahad mängu lõpetada?');
  await shot(page, 'phone-4-surrender');
  await page.getByRole('button', { name: 'Jätka mängimist' }).click();
  await expect(ask).toHaveCount(0);
  const still = ((await (await page.request.get(`/api/parent/punktid/games/${gameId}?seat=henrik`)).json()) as { game: GameView }).game;
  expect(still.status).toBe('running');

  // Ending by agreement (KO 22.12): offered, waiting, taken back.
  await flag.click();
  await page.getByRole('button', { name: 'Paku lõpetamist' }).click();
  await expect(page.getByText('Pakkusid lõpetamist, ootame vastust')).toBeVisible();
  await flag.click();
  await page.getByRole('button', { name: 'Võta pakkumine tagasi' }).click();
  await expect(page.locator('.pk-status')).toHaveCount(0);

  // Long names and three-digit scores still fit the bar on a small phone.
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator('.pk-chip-score.pk-score-0 .pk-chip-value').evaluate((node) => { node.textContent = '128'; });
  await page.locator('.pk-chip-score.pk-score-1 .pk-chip-value').evaluate((node) => { node.textContent = '97'; });
  for (const item of await page.locator('.pk-bar > *').all()) {
    const box = (await item.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
  }
  await shot(page, 'phone-5-big-scores');

  // A surrender confirmed ends the game with an end card.
  await flag.click();
  await page.getByRole('button', { name: 'Anna alla' }).click();
  await expect(page.getByRole('dialog', { name: 'Mäng läbi' })).toContainText('Kaspar võitis!');
  // The end screen's numbers (KO 19.12).
  const end = page.getByRole('dialog', { name: 'Mäng läbi' });
  for (const label of ['Püütud täppe kokku', 'Mäng kestis', 'Kaspar pani täppe', 'Henrik pani täppe', 'Täppe kokku', 'Laud täis']) await expect(end.getByText(label, { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Uus mäng Kaspariga' })).toBeVisible();
  await shot(page, 'phone-6-end');
  // The win is celebrated once, with confetti, and the end card can replay
  // the whole game fast (KO 24.12).
  await expect(page.locator('.pk-confetti')).toHaveCount(64);
  await page.getByRole('button', { name: 'Vaata kordust' }).click();
  await expect(page.getByText('Kordus', { exact: true })).toBeVisible();
  await expect(end).toBeHidden();
  await expect(end).toBeVisible();
  await page.getByRole('button', { name: 'Vaata lauda' }).click();
  await expect(end).toBeHidden();
  await shot(page, 'phone-6b-end-closed');
  // The end card comes back, with its new game and replay.
  await page.getByRole('button', { name: 'Mängu kokkuvõte' }).click();
  await expect(end).toBeVisible();

  await page.setViewportSize({ width: 1024, height: 768 });
  await page.reload();
  await expect(board).toBeVisible();
  await expect(page.locator('.pk-area')).toHaveCount(1);
  const wide = (await board.boundingBox())!;
  expect(wide.width).toBeGreaterThanOrEqual(1020);
  await shot(page, 'tablet-1-board');

  await clearRunning(page);
});

test('a game ends by agreement and the score decides', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await authenticateFamily(page);
  await signInAsParent(page);
  await clearRunning(page);
  const headers = await parentHeaders(page);
  const started = await page.request.post('/api/parent/punktid/games?seat=eneli', { data: { opponent: 'henrik', mode: 'endless', target: null, actionId: actionId() }, headers });
  let game = ((await started.json()) as { game: GameView }).game;
  game = await move(page, 'henrik', game, 29, 29);
  const offer = await page.request.post(`/api/parent/punktid/games/${game.id}/moves?seat=eneli`, { data: { end: 'offer', moveCount: game.moveCount, actionId: actionId() }, headers });
  expect(offer.status()).toBe(200);

  await navigateStable(page, `/vanem/punktid/${game.id}?seat=henrik`);
  const ask = page.getByRole('alertdialog', { name: 'Pakkumine mäng lõpetada' });
  await expect(ask).toContainText('Eneli pakub mängu lõpetada');
  await expect(ask).toContainText('Tuleb viik.');
  await shot(page, 'phone-7-offer');
  await ask.getByRole('button', { name: 'Nõus, lõpetame' }).click();
  const end = page.getByRole('dialog', { name: 'Mäng läbi' });
  await expect(end).toContainText('Viik!');
  await expect(end).toContainText('kokkuleppel');
});

test('with the one-tap setting a single tap places the dot, for that player only', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await authenticateFamily(page);
  await signInAsParent(page);
  await navigateStable(page, '/vanem/punktid?seat=henrik');
  const twoTaps = page.getByRole('button', { name: /^Kaks puudutust/ });
  const oneTap = page.getByRole('button', { name: /^Üks puudutus/ });
  await expect(twoTaps).toHaveAttribute('aria-pressed', 'true');
  await oneTap.click();
  await expect(oneTap).toHaveAttribute('aria-pressed', 'true');
  await oneTap.scrollIntoViewIfNeeded();
  await shot(page, 'tap-0-setting');
  // Eneli, on the same device, keeps two taps; Henrik's choice survives a reload.
  await pickSeat(page, 'eneli');
  await expect(twoTaps).toHaveAttribute('aria-pressed', 'true');
  await navigateStable(page, '/vanem/punktid?seat=henrik');
  await expect(oneTap).toHaveAttribute('aria-pressed', 'true');

  const started = await page.request.post('/api/parent/punktid/games?seat=henrik', { data: { local: true, name: 'Mari', mode: 'endless', target: null, actionId: actionId() }, headers: await parentHeaders(page) });
  const { game } = (await started.json()) as { game: GameView };
  await navigateStable(page, `/vanem/punktid/${game.id}?seat=henrik`);
  const turn = page.locator('.pk-chip-score[data-turn=true]');
  await expect(turn).toHaveAttribute('aria-label', /^Henrik: 0, käik$/);
  // Dragging the board still only moves it.
  const point = await pointOnScreen(page, 29, 29);
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x + 60, point.y + 40, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.pk-preview')).toHaveCount(0);
  await expect(turn).toHaveAttribute('aria-label', /^Henrik: 0, käik$/);

  const moved = await pointOnScreen(page, 29, 29);
  await page.mouse.click(moved.x, moved.y);
  await expect(turn).toHaveAttribute('aria-label', /^Mari: 0, käik$/);
  await expect(page.locator('.pk-preview')).toHaveCount(0);
  const after = ((await (await page.request.get(`/api/parent/punktid/games/${game.id}?seat=henrik`)).json()) as { game: GameView }).game;
  expect(after.moveCount).toBe(1);
  expect(after.cells[29 * after.size + 29]).toBe('a');
  await page.request.delete(`/api/parent/punktid/games/${game.id}?seat=henrik`, { headers: await parentHeaders(page) });
});

test('a player picks an X as their mark and the board draws it, captured ones too', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await authenticateFamily(page);
  await signInAsParent(page);
  await navigateStable(page, '/vanem/punktid?seat=henrik');
  const circle = page.getByRole('button', { name: 'Ring', exact: true });
  const cross = page.getByRole('button', { name: 'Rist', exact: true });
  await expect(circle).toHaveAttribute('aria-pressed', 'true');
  await cross.click();
  await expect(cross).toHaveAttribute('aria-pressed', 'true');
  await cross.scrollIntoViewIfNeeded();
  await shot(page, 'mark-0-setting');
  // Each player has their own.
  await pickSeat(page, 'eneli');
  await expect(circle).toHaveAttribute('aria-pressed', 'true');

  const started = await page.request.post('/api/parent/punktid/games?seat=henrik', { data: { local: true, name: 'Mari', mode: 'endless', target: null, actionId: actionId() }, headers: await parentHeaders(page) });
  let { game } = (await started.json()) as { game: GameView };
  expect(game.marks).toEqual(['cross', 'circle']);
  // Henrik rings one of Mari's dots, Mari rings one of Henrik's.
  const moves: Array<[number, number]> = [[29, 28], [29, 29], [28, 29], [33, 32], [30, 29], [32, 33], [33, 33], [34, 33], [29, 30], [33, 34]];
  for (const [x, y] of moves) game = await move(page, 'henrik', game, x, y);
  expect(game.scores).toEqual([1, 1]);
  await navigateStable(page, `/vanem/punktid/${game.id}?seat=henrik`);
  await expect(page.locator('.pk-cross.pk-dot-0')).toHaveCount(4);
  await expect(page.locator('.pk-dot.pk-dot-1')).toHaveCount(4);
  await expect(page.locator('.pk-dead')).toHaveCount(2);
  expect(await page.locator('.pk-cross').first().evaluate((node) => getComputedStyle(node).stroke)).not.toBe('none');
  const point = await pointOnScreen(page, 31, 31);
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('.pk-cross-preview')).toHaveCount(1);
  await shot(page, 'mark-1-board');

  // The new X is marked by an outline of its own shape: nothing round stays
  // on it, neither from the landing nor from the ripple (KO 25.12).
  await page.mouse.click(point.x, point.y);
  await expect(page.locator('.pk-cross.pk-dot-0')).toHaveCount(5);
  await expect(page.locator('.pk-last-cross')).toHaveCount(1);
  await expect(page.locator('.pk-last circle, .pk-d-plop:not(.pk-cross)')).toHaveCount(0);
  await expect(page.locator('.pk-ripple')).toHaveCSS('opacity', '0', { timeout: 10_000 });
  await shot(page, 'mark-2-new-cross');
  // A new round dot keeps its ring, and its ripple goes away too.
  const round = await pointOnScreen(page, 31, 29);
  await page.mouse.click(round.x, round.y);
  await page.mouse.click(round.x, round.y);
  await expect(page.locator('circle.pk-last-ring')).toHaveCount(1);
  await expect(page.locator('.pk-last-cross')).toHaveCount(0);
  await expect(page.locator('.pk-ripple')).toHaveCSS('opacity', '0', { timeout: 10_000 });
  await shot(page, 'mark-3-new-dot');

  await page.request.delete(`/api/parent/punktid/games/${game.id}?seat=henrik`, { headers: await parentHeaders(page) });
  await page.request.post('/api/parent/punktid/mark?seat=henrik', { data: { mark: 'circle' }, headers: await parentHeaders(page) });
});

test('a child switches Punktid notifications off on their own page, for themselves only', async ({ page, browser }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await authenticateFamily(page);
  await signInAsParent(page);
  const headers = await parentHeaders(page);
  await page.request.post('/api/parent/punktid/children', { data: { open: true }, headers });

  // A failed earlier run may have left it off (one shared database).
  await page.request.post('/api/parent/punktid/notices?seat=kaspar', { data: { on: true }, headers });

  // Kaspar's own phone: the family session, no parent.
  const phone = await browser.newContext({ viewport: { width: 320, height: 640 } });
  const kaspar = await phone.newPage();
  await authenticateFamily(kaspar);
  await navigateStable(kaspar, '/kaspar/punktid');
  // Their own seat only.
  await expect(kaspar.getByLabel('Kelle kohal mängid')).toHaveCount(0);
  const notices = kaspar.getByRole('switch', { name: 'Punktide teavitused' });
  await expect(notices).toBeChecked();
  await notices.click();
  await expect(notices).not.toBeChecked();
  await kaspar.getByRole('button', { name: /^Värv: / }).click();
  await expect(kaspar.getByRole('radiogroup', { name: 'Täppide värv' })).toBeVisible();
  expect(await kaspar.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  for (const control of await kaspar.locator('.pk-list-icon, .pk-tabs button, .pk-seg button, .pk-go, .pk-color-now, .pk-swatch, .pk-line').all()) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await shot(kaspar, 'child-0-front-320');
  await kaspar.getByRole('link', { name: 'Statistika' }).click();
  await kaspar.waitForURL(/\/kaspar\/punktid\/statistika$/);
  await expect(kaspar.getByRole('heading', { name: 'Võite' })).toBeVisible();
  expect(await kaspar.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await shot(kaspar, 'child-1-stats-320');
  await kaspar.getByRole('link', { name: 'Tagasi Punktide lehele' }).click();
  await kaspar.waitForURL(/\/kaspar\/punktid$/);
  await kaspar.reload();
  await expect(notices).not.toBeChecked();
  const seen = await (await page.request.get('/api/parent/punktid?seat=henrik')).json() as DashboardResponse;
  expect(seen.notices).toEqual({ kaspar: false, janne: true, henrik: true, eneli: true });

  await notices.click();
  await expect(notices).toBeChecked();
  await phone.close();
  await page.request.post('/api/parent/punktid/children', { data: { open: false }, headers });
});

test('two people play on one phone: start with a name, take turns on the same screen, delete', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await authenticateFamily(page);
  await signInAsParent(page);
  await navigateStable(page, '/vanem/punktid?seat=henrik');

  await tab(page, 'Kahekesi').click();
  // The opened form and the goal stay inside a small phone's screen.
  await page.setViewportSize({ width: 320, height: 640 });
  await page.getByRole('button', { name: 'Punktideni' }).click();
  await page.getByRole('button', { name: '5 rohkem' }).click();
  await expect(page.getByLabel('Võidab, kes püüab enne')).toHaveValue('25');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const alusta = (await page.getByRole('button', { name: 'Alusta' }).boundingBox())!;
  expect(alusta.x + alusta.width).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Lõputu' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel('Kellega mängid sellest telefonist?').fill('Mari');
  await shot(page, 'local-0-start');
  await page.getByRole('button', { name: 'Alusta' }).click();
  await page.waitForURL(/\/vanem\/punktid\/pk_/);
  const gameId = new URL(page.url()).pathname.split('/').pop()!;

  // Henrik moves first, then Mari on the same screen: both by tap and tap,
  // near the middle of the 60 × 60 board, where an empty board opens.
  const bar = page.locator('.pk-chip-score[data-turn=true]');
  await expect(bar).toHaveAttribute('aria-label', /^Henrik: 0, käik$/);
  for (const [x, y, next] of [[29, 29, 'Mari'], [30, 30, 'Henrik']] as const) {
    const point = await pointOnScreen(page, x, y);
    await page.mouse.click(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    await expect(bar).toHaveAttribute('aria-label', new RegExp(`^${next}: 0, käik$`));
  }
  await shot(page, 'local-1-board');
  const game = ((await (await page.request.get(`/api/parent/punktid/games/${gameId}?seat=henrik`)).json()) as { game: GameView }).game;
  expect(game.moveCount).toBe(2);
  expect(game.kind).toBe('local');
  // Not visible from another seat.
  expect((await page.request.get(`/api/parent/punktid/games/${gameId}?seat=eneli`)).status()).toBe(404);

  // Back on the list: the game waits under "Siin telefonis" and can be deleted after a confirm.
  await navigateStable(page, '/vanem/punktid?seat=henrik');
  await tab(page, 'Kahekesi').click();
  const row = page.getByRole('link', { name: /Henrik – Mari/ }).first();
  await expect(row).toBeVisible();
  await shot(page, 'local-2-list');
  const before = await page.getByRole('button', { name: /^Kustuta mäng Henrik – Mari$/ }).count();
  await page.getByRole('button', { name: /^Kustuta mäng Henrik – Mari$/ }).first().click();
  await page.getByRole('button', { name: 'Kustuta', exact: true }).click();
  await expect(page.getByRole('button', { name: /^Kustuta mäng Henrik – Mari$/ })).toHaveCount(before - 1);
  expect((await page.request.get(`/api/parent/punktid/games/${gameId}?seat=henrik`)).status()).toBe(404);
});
