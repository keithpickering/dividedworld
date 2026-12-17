import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { settledPost } from './settled.ts';
import { settled } from './settled.ts';

/**
 * Console Slog's forms in a browser (docs/plans/2026-11-28-slog-forms-plan.md, Task 8). One case: Heads Will Roll's loose-reactions line
 * ("This post's reactions are loose inside it.") stands over Console Slog's near-black terminal ground, and its text must read there: 4.5:1 against
 * what it is drawn on, in a light board and a dark one. The line brings its own ground (engine/ui/reactions/reactions.css); without it the board's dark
 * text sat on the terminal's black, at about 1.1:1.
 *
 * `KB_POISON=slog-line-ground` plants the defect after the page is drawn: the line's own ground removed and its text made dark. The case then fails at the ratio.
 */
const POISON = (process.env.KB_POISON ?? '').split(',').includes('slog-line-ground');
test.use({ bypassCSP: true });
const TAG = 'THE-WORDS-OF-THE-SLOG-FORMS-POST';

async function open(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate((tag) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const made = fake.seed.thread('general', w.__kbDemo.characters.spritey, 'Slog forms', 'The thread the forms are on.');
    const post = fake.seed.post(made.thread, w.__kbDemo.characters.spritey, `${tag} The physics in the original engine were never the problem.`);
    const caster = fake.seed.character(fake.seed.account('slog-forms-caster', { seasoned: true }), 'Casty', 'face');
    ['thumbs-up', 'thumbs-up', 'fire'].forEach((kind, i) => { const who = fake.seed.account(`reactor-${i}`, { seasoned: true }); fake.seed.react(who, fake.seed.character(who, `Reactor ${i}`, 'face'), post, kind); });
    fake.seed.card(caster, post, 'heads-will-roll', { layer: 1, live: true, config: {}, message: '' });
    fake.seed.card(caster, post, 'console-slog', { layer: 2, live: true, config: {}, message: '' });
    return made.thread;
  }, TAG);
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  const line = page.locator('.kb-reactions[data-kb-loose] .kb-reactions-line').first();
  await line.waitFor({ timeout: 20_000 });
  /* The line is drawn before the post's cards' code has arrived (the content area says `data-kb-loading` meanwhile), and when Console Slog's arrives it pads its
     terminal and the line moves 16 px right and 38 px up into it. A photograph that measured the line's box before that move and took its pixels after read the
     monitor's beige case beside it (#1877), and one taken before it read no Console Slog at all. So the case waits for Console Slog to be drawn in the line's
     post, then for the post to settle, before it reads anything. */
  await expect(page.locator('[data-kb-content-area]', { has: line }).locator('[data-kb-slog]')).toBeAttached({ timeout: 20_000 });
  await settledPost(page, line);
  await page.evaluate(() => document.fonts.ready);
  /* Heads Will Roll's line is drawn before Console Slog's case: the terminal's code loads on its own, and when it mounts it makes room in the area (the line moves up about 38px) and lays its beige case (about rgb(163,155,135)) over the area's foot. A read taken in between photographs the case where the line was, 2.43:1 (seen on main too, about one run in eighty under load). So the read waits for the terminal's own layers, for no landing's card or flood (a play that arrives live is thrown at its post, docs/plans/2026-12-16-play-landing-plan.md; this one is seeded and does not land), and for the page to be at rest. */
  await page.locator('[data-kb-content-area] .dw-slog-bezel').first().waitFor({ state: 'attached', timeout: 20_000 });
  await page.waitForFunction(() => document.querySelector('.kb-landing-layer, .kb-landing-flood') === null, null, { timeout: 15_000 });
  await settled(page, { loops: true });
}

/**
 * The line's WCAG contrast against what it is drawn on. The ground is read from the pixels: the line's text made clear, its box photographed, and the
 * box's mean color taken (the computed colors of the elements would miss what the terminal's layers paint under it).
 */
const ratio = async (page: Page) => {
  const line = page.locator('.kb-reactions[data-kb-loose] .kb-reactions-line').first();
  await line.scrollIntoViewIfNeeded();
  if (POISON) await line.evaluate((el: HTMLElement) => { el.style.background = 'transparent'; el.style.color = '#222'; });
  const fg = await line.evaluate((el) => getComputedStyle(el).color);
  await line.evaluate((el: HTMLElement) => { el.dataset.was = el.style.color; el.style.color = 'transparent'; });
  const shot = (await line.screenshot()).toString('base64');
  await line.evaluate((el: HTMLElement) => { el.style.color = el.dataset.was ?? ''; });
  return page.evaluate(async ({ shot, fg }) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${shot}`)).blob());
    const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data; let r = 0, gr = 0, b = 0; const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { r += d[i]!; gr += d[i + 1]!; b += d[i + 2]!; }
    const ground = { r: r / n, g: gr / n, b: b / n };
    const m = fg.match(/[\d.]+/g)!.map(Number); const text = { r: m[0]!, g: m[1]!, b: m[2]! };
    const lum = ({ r, g, b }: { r: number; g: number; b: number }) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const [x, y] = [lum(text), lum(ground)];
    return { ratio: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), fg, bg: `rgb(${Math.round(ground.r)},${Math.round(ground.g)},${Math.round(ground.b)})` };
  }, { shot, fg });
};

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} board`, () => {
    test.use({ colorScheme: scheme });
    test('the loose reactions line reads over Console Slog\'s ground (4.5:1)', async ({ page }) => {
      await open(page);
      const r = await ratio(page);
      console.log(`slog-forms ${scheme}: ${r.ratio.toFixed(2)} fg ${r.fg} on ${r.bg}`);
      expect(r.ratio, `the line's contrast against its ground (${r.fg} on ${r.bg})`).toBeGreaterThanOrEqual(4.5);
    });
  });
}
