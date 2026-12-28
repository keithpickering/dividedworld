import { expect, test, type Page } from '@playwright/test';

/**
 * The window toy's own cases, beside its acceptance specs (docs/plans/2026-12-19-window-toy-plan.md). Read on the demo world, signed in, at 1280 by 800.
 */
test.use({ viewport: { width: 1280, height: 800 } });
test.setTimeout(90_000);

const caption = (page: Page, name: string) => page.locator('.kb-titlebar').first().getByRole('group', { name: 'Window' }).getByRole('button', { name });

/** The page scrolled down in steps a reader's wheel would make, so each post on the way comes into view. */
const scrollDown = (page: Page) => page.evaluate(async () => { for (let y = window.scrollY; y < document.documentElement.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } });

/** The board, scrolled to some y, and the thread opened from it; returns the y the board was left at. */
async function boardThenThread(page: Page): Promise<number> {
  await page.goto('/b/general');
  const board = page.url();
  await expect(page.getByRole('link', { name: 'The long one' }).first()).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => window.scrollTo(0, 220));
  /* The link is brought into view first and the place read after, since a click that must scroll to it would move the board: the y is the one the board is left at, not assumed. */
  await page.getByRole('link', { name: 'The long one' }).first().scrollIntoViewIfNeeded();
  const y = await page.evaluate(() => window.scrollY);
  expect(y).toBeGreaterThan(0);
  await page.getByRole('link', { name: 'The long one' }).first().click({ timeout: 20_000 });
  await page.waitForURL((u) => u.toString() !== board, { timeout: 20_000 });
  await expect(page.locator('main.kb-page')).toBeVisible();
  return y;
}

test('Back after Back alone restores the board\'s scroll (the baseline the toy must keep)', async ({ page }) => {
  const y = await boardThenThread(page);
  await page.goBack();
  await expect(page.getByRole('link', { name: 'The long one' }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBeGreaterThan(y - 4);
  expect(Math.abs((await page.evaluate(() => window.scrollY)) - y)).toBeLessThanOrEqual(4);
});

test('Minimize in the thread, then Back: the board is open at the scroll it was left at', async ({ page }) => {
  const y = await boardThenThread(page);
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  await page.goBack();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  await expect(page.getByRole('link', { name: 'The long one' }).first()).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => Math.abs((await page.evaluate(() => window.scrollY)) - y), { timeout: 5_000 }).toBeLessThanOrEqual(4);
});

test('Minimize, wait past the read debounce, restore: nothing was marked read while away', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  /* The fake does not record its calls: the page's markRead is wrapped to say when it is asked, for this case alone. */
  await page.evaluate(() => {
    const w = globalThis as unknown as { __kbFake: { markRead: (...a: unknown[]) => unknown }; __reads: { at: number; args: string; away: boolean }[] };
    w.__reads = [];
    const real = w.__kbFake.markRead.bind(w.__kbFake);
    w.__kbFake.markRead = (...a: unknown[]) => { w.__reads.push({ at: Date.now(), args: JSON.stringify(a), away: document.documentElement.hasAttribute('data-kb-window') }); return real(...a); };
  });
  await page.getByRole('link', { name: 'The long one' }).first().click({ timeout: 20_000 });
  await expect(page.locator('main.kb-page')).toBeVisible();
  /* What the reader saw before Minimize is read as it always was, a debounce after: reads do go out while the window is open, so a case that never calls markRead cannot pass. */
  await expect.poll(() => page.evaluate(() => (globalThis as unknown as { __reads: unknown[] }).__reads.length), { timeout: 10_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(2_000);
  const reads = () => page.evaluate(() => (globalThis as unknown as { __reads: { away: boolean }[] }).__reads);
  expect((await reads()).every((r) => !r.away)).toBe(true);
  const before = (await reads()).length;
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  /* Away the page is not laid out, so a scroll to the foot brings no later post into view: were it laid out, the foot's posts would be read now. */
  await scrollDown(page);
  await page.waitForTimeout(3_000);
  expect((await reads()).length).toBe(before);
  await page.locator('button.kb-taskbar-item').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  /* Back open, the same scroll reads on: the later posts go out, none of them while away. */
  await scrollDown(page);
  await expect.poll(async () => (await reads()).length, { timeout: 10_000 }).toBeGreaterThan(before);
  expect((await reads()).filter((r) => r.away)).toEqual([]);
});

test('The layers that follow a post are not drawn while the window is away, and are when it is back', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => {
    const add = (tag: string, attrs: Record<string, string>) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); el.id = `probe-${tag}-${Object.values(attrs)[0]}`.replace(/\W/gu, '-'); document.body.append(el); return el.id; };
    (globalThis as unknown as { __probes: string[] }).__probes = [
      add('canvas', { class: 'kb-shine-cling' }),
      add('canvas', { 'data-kb-landing': 'x' }),
      add('div', { class: 'kb-float' }),
      add('div', { class: 'kb-tooltip-wrap' }),
      add('div', { class: 'kb-whoops-cursor' }),
      add('div', { class: 'kb-selection-quote' }),
    ];
  });
  const display = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).display);
  const probes = await page.evaluate(() => (globalThis as unknown as { __probes: string[] }).__probes);
  const kept = ['.kb-hud', '.kb-toasts', 'button.kb-desktop-icon', 'button.kb-taskbar-item'];
  for (const id of probes) expect(await display(`#${id}`), id).not.toBe('none');
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  for (const id of probes) expect(await display(`#${id}`), id).toBe('none');
  for (const sel of kept) expect(await display(sel), sel).not.toBe('none');
  await page.locator('button.kb-taskbar-item').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  for (const id of probes) expect(await display(`#${id}`), id).not.toBe('none');
});

test('A modal opened from the HUD while away, then closed, leaves the taskbar item working', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  const opener = page.locator('.kb-hud button.kb-hud-turn, .kb-hud button.kb-hud-secret').first();
  await opener.click({ timeout: 10_000 });
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.locator('button.kb-taskbar-item').click();
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  await expect(page.locator('main.kb-page')).toBeVisible();
});

test('A toast\'s link pressed while minimized lands on its page with the window open', async ({ page }) => {
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await caption(page, 'Minimize').click();
  await expect(page.locator('html')).toHaveAttribute('data-kb-window', 'minimized');
  /* A ruling on one of the player's posts, as the server would announce it; its toast links to the thread. */
  await page.evaluate(async () => {
    const w = globalThis as unknown as { __kbFake: { thread: (id: string) => Promise<unknown>; acts: (t: string, a: number, b: number) => Promise<{ id: string }[]>; seed: { alert: (account: string, a: { kind: string; act: string; character: string; sub?: string }) => void } }; __kbDemo: { me: string; thread: string; characters: { pipewrench: string } } };
    const [first] = await w.__kbFake.acts(w.__kbDemo.thread, 1, 1);
    w.__kbFake.seed.alert(w.__kbDemo.me, { kind: 'ruling', act: first!.id, character: w.__kbDemo.characters.pipewrench, sub: 'warning' });
  });
  const toast = page.locator('.kb-toast').first();
  await expect(toast).toBeVisible({ timeout: 10_000 });
  await toast.getByRole('link').first().click();
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 10_000 }).toMatch(/^\/t\//u);
  await expect(page.locator('html')).not.toHaveAttribute('data-kb-window', /.*/u);
  await expect(page.locator('main.kb-page')).toBeVisible();
});
