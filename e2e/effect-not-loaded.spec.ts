import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * A card effect whose code file is gone (issue #2772), as in a tab open since before a release: every effect and cover file the page asks for answers 404 until a document is loaded again.
 * Before the fix the whole page went blank (`#root` empty).
 */
const FILES = /\/assets\/(Effect|Cover|Compose)-[^/]*\.js$/;
const MESSAGE = "A card on this post didn't load. Reload the page to see the post.";

/**
 * Whether this browser keeps a failed import. Browsers differ: Chromium 153 keeps the failure and answers every later ask with it, and
 * Chromium 159 asks the network again. So the quiet second ask reaches the network in one kind and not in the other, and a test that
 * turns on it asks the page which it is and holds each kind to its own answer.
 */
async function keepsFailure(page: Page): Promise<boolean> {
  let probes = 0;
  await page.route('**/probe-import.js', (r) => { probes += 1; return probes === 1 ? r.fulfill({ status: 404, body: '' }) : r.fulfill({ contentType: 'text/javascript', body: 'export default 1;' }); });
  const keeps = await page.evaluate(async () => {
    const at = '/probe-import.js';
    const lands = () => import(at).then(() => true, () => false);
    await lands();
    return !(await lands());
  });
  expect(probes).toBe(keeps ? 1 : 2);
  return keeps;
}

/** Opens the demo's thread with `cards` on its third post, their files gone. `missing` counts the asks that were refused. */
async function openGone(page: Page, cards: readonly string[]) {
  const seen = { missing: 0, documents: 0 };
  let over = false;
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  page.on('request', (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) { seen.documents += 1; over = true; } });
  await page.route(FILES, (r) => { if (over) return r.continue(); seen.missing += 1; return r.fulfill({ status: 404, body: '' }); });
  await page.evaluate(async (played) => {
    const w = globalThis as unknown as E2eWindow;
    const thread = w.__kbDemo.thread;
    const post = (await w.__kbFake.acts(thread, 1, 30)).filter((a) => a.kind === 'post')[2]!;
    played.forEach((card, i) => w.__kbFake.seed.card(w.__kbDemo.characters.spritey, post.id, card, { layer: 1, live: true, config: {}, message: '', id: `00000000-0000-4000-8000-0000000277${20 + i}` }));
    history.pushState(null, '', `/t/${thread}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, [...cards]);
  return seen;
}

for (const card of ['whoops', 'hot-box', 'stick-around', 'console-slog', 'graffiti', 'autocorrect']) {
  test(`${card}: its post alone is covered, border to border, with a Reload that can be pressed`, async ({ page }) => {
    const seen = await openGone(page, [card]);
    const message = page.getByText(MESSAGE);
    await expect(message).toHaveCount(1);
    const post = page.locator('article', { has: message });
    await message.scrollIntoViewIfNeeded();
    /* The thread around it is there. */
    expect(await page.locator('article').count()).toBeGreaterThan(3);
    const fills = await post.evaluate((el) => {
      const area = el.querySelector('[data-kb-content-area]')!;
      const [a, c] = [area.getBoundingClientRect(), area.querySelector('.kb-unloaded')!.getBoundingClientRect()];
      return [c.left - a.left - area.clientLeft, c.top - a.top - area.clientTop, c.width - area.clientWidth, c.height - area.clientHeight].map((n) => Math.abs(n));
    });
    /* A border of part of a pixel leaves up to one between the two. */
    expect(Math.max(...fills)).toBeLessThanOrEqual(1);
    /* No word under it is read out, selected or tabbed to. */
    const bare = await post.evaluate((el) => {
      const box = el.querySelector('[data-kb-words-box]')!;
      const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.textContent!.trim() !== '' && !n.parentElement!.closest('[aria-hidden="true"], [inert]')) out.push(n.textContent!);
      return out;
    });
    expect(bare).toEqual([]);
    await post.getByRole('button', { name: 'Reload', exact: true }).click();
    await expect.poll(() => seen.documents).toBe(1);
  });
}

test('in a spun thread the ORIGIN box covers the post it shows, and nothing over the message hides it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.route(FILES, (r) => r.fulfill({ status: 404, body: '' }));
  await page.evaluate(async () => {
    const { __kbFake: fake, __kbDemo: { characters } } = globalThis as unknown as E2eWindow;
    const { thread } = fake.seed.thread('general', characters.spritey, 'Short', 'First.');
    const post = fake.seed.post(thread, characters.spritey, 'Hi.');
    fake.seed.card(characters.spritey, post, 'whoops', { layer: 1, live: true, config: { color: '#ff2bd6', seed: 2772 }, message: '' });
    const spun = await fake.spin(post, characters.hooligan, 'Spun off', 'Taking this elsewhere.');
    if (!spun.ok) throw new Error('the spin was refused');
    history.pushState(null, '', `/t/${spun.value.thread.id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  const area = page.locator('.kb-origin-area');
  await expect(area.getByText(MESSAGE)).toHaveCount(1);
  for (const part of [area.getByText(MESSAGE), area.getByRole('button', { name: 'Reload' })]) {
    await part.scrollIntoViewIfNeeded();
    expect(await part.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [[r.left + 2, r.top + 2], [r.right - 2, r.bottom - 2]].every(([x, y]) => el.contains(document.elementFromPoint(x!, y!)) || document.elementFromPoint(x!, y!)?.contains(el) === true);
    })).toBe(true);
  }
});

test('a card that covers the row: the row stays hidden, with the message over it', async ({ page }) => {
  await openGone(page, ['its-curtains']);
  const host = page.locator('.kb-row-cover');
  await expect(host.getByText(MESSAGE)).toBeVisible();
  await expect(host.getByRole('button', { name: 'Reload' })).toBeVisible();
});

test('an effect that covers nothing is not drawn, and its post reads as ever', async ({ page }) => {
  const seen = await openGone(page, ['feelin-fab']);
  await expect.poll(() => seen.missing).toBeGreaterThan(0);
  /* Past the second ask, a half second after the first. How many asks reach the network is the browser's own: one kind adds a preload's, one keeps the failure. */
  await page.waitForTimeout(1500);
  await expect(page.getByText(MESSAGE)).toHaveCount(0);
  expect(await page.locator('article').count()).toBeGreaterThan(3);
  expect(seen.documents).toBe(0);
});

test('a file that is there again at the second ask draws the effect with nothing said, or is said not to have loaded where the browser keeps the failure', async ({ page }) => {
  /* Each file is missing at the first ask for it alone. */
  const asked = new Set<string>();
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const keeps = await keepsFailure(page);
  await page.route(FILES, (r) => { const file = r.request().url(); if (asked.has(file)) return r.continue(); asked.add(file); return r.fulfill({ status: 404, body: '' }); });
  await page.evaluate(() => {
    const { __kbFake: fake, __kbDemo: { characters } } = globalThis as unknown as E2eWindow;
    const { thread } = fake.seed.thread('general', characters.spritey, 'Short', 'First.');
    fake.seed.card(characters.spritey, fake.seed.post(thread, characters.spritey, 'Hi.'), 'whoops', { layer: 1, live: true, config: { color: '#ff2bd6', seed: 2772 }, message: '' });
    history.pushState(null, '', `/t/${thread}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  if (keeps) {
    await expect(page.getByText(MESSAGE)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(page.locator('[data-kb-effect-ink]')).toHaveCount(0);
  } else {
    await expect(page.locator('[data-kb-effect-ink]').first()).toBeAttached();
    await expect(page.getByText(MESSAGE)).toHaveCount(0);
  }
  expect(asked.size).toBeGreaterThan(0);
});

test('a reply being written is there again after Reload', async ({ page }) => {
  await page.goto('/b/general');
  await page.locator('.kb-thread-list a[href^="/t/"]').first().click();
  const box = page.getByRole('textbox', { name: /reply|message/i }).first();
  await box.fill('half a thought');
  await page.route(FILES, (r) => r.fulfill({ status: 404, body: '' }));
  await page.evaluate(async () => {
    const w = globalThis as unknown as E2eWindow;
    const thread = location.pathname.split('/')[2]!;
    const post = (await w.__kbFake.acts(thread, 1, 30)).filter((a) => a.kind === 'post')[0]!;
    w.__kbFake.seed.card(w.__kbDemo.characters.spritey, post.id, 'whoops', { layer: 1, live: true, config: { color: '#ff2bd6', seed: 2772 }, message: '', id: '00000000-0000-4000-8000-000000027750' });
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(box).toHaveValue('half a thought');
});

test('beside a bright effect that did load, the message is in the board\'s ink on the board\'s ground', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(() => {
    const { __kbFake: fake, __kbDemo: { characters } } = globalThis as unknown as E2eWindow;
    const { thread } = fake.seed.thread('general', characters.spritey, 'Short', 'First.');
    fake.seed.card(characters.spritey, fake.seed.post(thread, characters.spritey, 'Hi.'), 'feelin-fab', { layer: 1, live: true, config: {}, message: '' });
    history.pushState(null, '', `/t/${thread}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
    return thread;
  });
  await expect(page.locator('.dw-fab-foil')).toHaveCount(1);
  await page.evaluate(() => { document.documentElement.setAttribute('data-kb-effects', 'bright'); });
  const bright = page.locator('[data-kb-bright-ink]');
  await expect(bright).toHaveCount(1);
  await page.route(FILES, (r) => r.fulfill({ status: 404, body: '' }));
  await page.evaluate(async (id) => {
    const { __kbFake: fake, __kbDemo: { characters } } = globalThis as unknown as E2eWindow;
    const post = (await fake.acts(id, 1, 30)).filter((a) => a.kind === 'post')[1]!;
    fake.seed.card(characters.spritey, post.id, 'whoops', { layer: 1, live: true, config: { color: '#ff2bd6', seed: 2772 }, message: '' });
    history.pushState(null, '', '/b/general');
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, thread);
  /* Away and back in the same page: the foil's code is held, and the splat's is asked for and gone. */
  await expect(page.locator('article')).toHaveCount(0);
  await page.evaluate((id) => { history.pushState(null, '', `/t/${id}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  const message = page.getByText(MESSAGE);
  await expect(message).toHaveCount(1);
  await expect(bright).toHaveCount(1);
  const [ink, board, shadow] = await message.evaluate((el) => {
    const plain = document.body.appendChild(document.createElement('p'));
    plain.style.color = 'var(--kb-board-fg)';
    const out = [getComputedStyle(el).color, getComputedStyle(plain).color, getComputedStyle(el).textShadow];
    plain.remove();
    return out;
  });
  expect(ink).toBe(board);
  expect(shadow).toBe('none');
});
