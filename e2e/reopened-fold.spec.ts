import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { effectsLoaded, settled } from './settled.ts';

/**
 * Effects under a fold that is shut and reopened (#2437, #2438). A shut row has no size, so what an effect or the engine measures of the post is measured in the opening's first frames, while the row is turned nearly edge on;
 * the end of the swing changes no size, so nothing asks again. Each case reads what stands once the swing is over against the same post with no fold on it (or, for what depends on where the post is on the screen, against the
 * same page asked again). In the app, under the site's own content security policy (Playwright's default; nothing here bypasses it). Autocorrect's case is e2e/autocorrect.spec.ts's (#2435).
 */
const PARAGRAPH = 'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings. The physics in the original engine were never the problem, and I will say so again. Stop asking for slopes, and leave the default settings alone. Anyone who has shipped a level knows how long a slope takes, and nobody who asks for one has ever drawn the tiles.';
/*
 * Four paragraphs by a character with a short sidebar: the words fill most of the body, so a shine effect's sharpness follows their box (a line of words is drawn at the least sharpness whatever was read), and the row rests on a whole
 * px, so no late change of size measures the post again once the swing is over.
 */
const SAID = [PARAGRAPH, PARAGRAPH, PARAGRAPH, PARAGRAPH].join('\n\n');
interface Card { readonly card: string; readonly config?: Record<string, unknown>; readonly state?: Record<string, unknown> }

const post = (page: Page) => page.locator('article', { hasText: 'I played forty' }).last();
const bar = (page: Page) => post(page).locator('.kb-fold-toggle');

/** A thread whose second post carries `on` and, with `fold`, a fold laid over it. */
async function openPost(page: Page, on: Card, fold: boolean, drawn: string) {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(async ({ said, first, folded }) => {
    const { __kbFake: fake, __kbDemo: { characters, me } } = globalThis as E2eWindow;
    const made = fake.seed.thread('general', characters.spritey, 'Folded', 'The thread the post is in.');
    const target = fake.seed.post(made.thread, characters.pipewrench, said);
    const caster = fake.seed.character(fake.seed.account('fold-caster', { seasoned: true }), 'Casty', 'face');
    const cards: Card[] = [first, ...(folded ? [{ card: 'below-the-fold' }] : [])];
    const day = 86_400_000, at = Date.now() - 2 * day;
    const ids = cards.map(({ card, config }, i) => fake.seed.card(caster, target, card, { layer: i + 1, live: true, config: config ?? {}, message: 'Folded', id: `00000000-0000-4000-8000-000000000d0${i + 1}`, at, ends: new Date(at + 7 * day).toISOString() }));
    if (first.state) { fake.signInAs(me); const saved = await fake.saveEffect(ids[0]!, characters.pipewrench, first.state); if (!saved.ok) throw new Error(JSON.stringify(saved)); }
    return made.thread;
  }, { said: SAID, first: on, folded: fold });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(post(page)).toBeVisible({ timeout: 20_000 });
  await effectsLoaded(page, drawn);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

/** The fold opened, shut, the look changed while it is shut, and the fold opened again: at rest when it returns. */
async function reopened(page: Page) {
  /* A slow device: with frames to spare, a card's own drawing may ask for another judgment after the swing, and hide the fault. */
  await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await bar(page).click();
  await settled(page, { loops: true });
  await bar(page).click();
  await expect(post(page).locator('[data-kb-post-row]').first()).toBeHidden();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  await bar(page).click();
  await settled(page, { loops: true });
  await expect(page.locator('[data-kb-fold-perspective]')).toHaveCount(0);
}

/** The words of the post as the engine has them: each stretch hidden from a selection (`covered`) and from Tab and a screen reader (`unread`). */
const judged = (page: Page) => post(page).evaluate((el) => {
  const words = (q: string) => [...el.querySelectorAll(`[data-kb-words-box] ${q}`)].map((s) => s.textContent);
  return { covered: words('[data-kb-covered]'), unread: words('[data-kb-unread]') };
});

test.describe('a fold shut and reopened over', () => {
  /* Most cases load the app twice, and reopen the fold on a slowed processor. */
  test.slow();

  test('Whoops!: the words marked covered are the ones the ink covers (#2437)', async ({ page }) => {
    const card = { card: 'whoops', config: {} };
    await openPost(page, card, false, '[data-kb-whoops]');
    await settled(page, { loops: true });
    await expect.poll(async () => (await judged(page)).covered.length).toBeGreaterThan(0);
    const bare = await judged(page);
    await openPost(page, card, true, '.kb-fold-toggle');
    await reopened(page);
    await expect.poll(() => judged(page)).toEqual(bare);
  });

  test('Hot Box, partly aired: the words in the aired band are the ones open and read out (#2437)', async ({ page }) => {
    const card = { card: 'hot-box', config: { color: '#ff69b4' }, state: { aired: 0.4 } };
    const readOut = () => post(page).locator('.dw-hotbox-way').first().textContent();
    await openPost(page, card, false, '.dw-hotbox-way');
    await settled(page, { loops: true });
    await expect.poll(async () => (await judged(page)).unread.length).toBeGreaterThan(0);
    const bare = await judged(page), said = await readOut();
    expect(said).toContain('I played forty');
    await openPost(page, card, true, '.kb-fold-toggle');
    await reopened(page);
    await expect.poll(() => judged(page)).toEqual(bare);
    await expect.poll(readOut).toBe(said);
  });

  for (const { card, name, canvas } of [{ card: 'glitter-bomb', name: 'Glitter Bomb', canvas: '.dw-glitter-under' }, { card: 'feelin-fab', name: "Feelin' Fab", canvas: 'canvas.dw-fab-foil' }]) {
    test(`${name}: it is drawn as sharp as with no fold (#2438)`, async ({ page }) => {
      const size = () => page.evaluate((q) => { const c = document.querySelector<HTMLCanvasElement>(q)!; return [c.width, c.height, c.clientWidth, c.clientHeight]; }, canvas);
      await openPost(page, { card }, false, canvas);
      await settled(page, { loops: true });
      await expect.poll(async () => (await size())[0]).toBeGreaterThan(300);
      const bare = await size();
      await openPost(page, { card }, true, '.kb-fold-toggle');
      await reopened(page);
      await expect.poll(size).toEqual(bare);
    });
  }

  test('Console Slog: its words wrap as with no fold, once the fold is first opened and once it is opened again (#2438)', async ({ page }) => {
    const high = () => page.locator('.dw-slog-out').first().evaluate((el: HTMLElement) => el.offsetHeight);
    await openPost(page, { card: 'console-slog' }, false, '.dw-slog-out');
    await settled(page, { loops: true });
    const bare = await high();
    expect(bare).toBeGreaterThan(100);
    await openPost(page, { card: 'console-slog' }, true, '.kb-fold-toggle');
    await bar(page).click();
    await settled(page, { loops: true });
    await expect.poll(high).toBe(bare);
    await bar(page).click();
    await expect(post(page).locator('[data-kb-post-row]').first()).toBeHidden();
    await reopened(page);
    await expect.poll(high).toBe(bare);
  });

  test("Laugh Track: a cue's glow is what its place on the screen says, before the pointer moves (#2438)", async ({ page }) => {
    const near = () => post(page).evaluate((el) => [...el.querySelectorAll<HTMLElement>('.dw-lt-cue')].map((p) => Number(p.style.getPropertyValue('--dw-lt-near') || 0)));
    await openPost(page, { card: 'laugh-track', config: { cues: [{ phrase: 'the default settings', sound: 'laugh' }, { phrase: 'drawn the tiles', sound: 'boo' }], seed: 7 } }, true, '.kb-fold-toggle');
    await reopened(page);
    await expect.poll(async () => Math.max(...await near())).toBeGreaterThan(0);
    const stands = await near();
    /* The watcher asks where every near place is again. */
    await page.evaluate(() => { window.dispatchEvent(new Event('resize')); return new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))); });
    const asked = await near();
    expect(stands.length).toBe(asked.length);
    stands.forEach((n, i) => expect(Math.abs(n - asked[i]!), `place ${i} glows at ${n}, and its place says ${asked[i]}`).toBeLessThanOrEqual(0.02));
  });
});
