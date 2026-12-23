import { expect, test, type Locator, type Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { obstacleCount, obstacleViolations, pageViolations, violations } from './axe.ts';
import type { E2eWindow } from './glass-screens.ts';
import { settled } from './settled.ts';
import { borderBox, frames, padBox, sampleHeads, slogTyped } from './boxes.ts';
import { armCard } from './focus.ts';
import { dialAt, keptSet, lockTheSet, turnDialTo } from './tune-dial.ts';
import { DIAL_STEP } from '../instances/divided-world/ui/tune-it-out/tuning.ts';
import { PAPERS, RIBBONS, type Wrap } from '../instances/divided-world/cards/present-wrapping.ts';
import { ASK, BOX_NAME, onlyWords } from '../instances/divided-world/ui/present-for-you/press.ts';
import { BADGE, MONITOR } from '../instances/divided-world/ui/console-slog/monitor.ts';

/**
 * Season Two's cards in a browser (docs/plans/2026-11-27-season-two-cards-plan.md, Task 14): Heads Will Roll, Console Slog, Tune It Out, AdFlock and Present For You on a post in a thread, the way a reader
 * meets them, and the row layers' order when four of them are on one post. Each card's own parts are Vitest's (instances/divided-world/ui/<card>/*.test.tsx); what is here is what only a browser decides: where a head,
 * a window or a set stands against the content area and the row, what a real key or pointer does, and what a reload keeps. The ORIGIN box's case for each card is in e2e/origin-effects.spec.ts (cases 24 to 28).
 *
 * The cases run in the app with a thread seeded through `__kbFake` (the e2e build's hook), as e2e/its-curtains.spec.ts does. The post is Spritey's, by the demo's other player, so the demo's player is a reader
 * who can react to it; the card is played by a character of a third player, so no card is the reader's own. A reload starts the fake's world over (web/src/demo.ts) and keeps the browser's storage, so a case that reloads
 * seeds the same play id again: what a card keeps in the reader's browser (`readerMemory`, keyed by the play) is what a reload brings back.
 *
 * Each case names the defect that turns it red, its poison, and `KB_POISON=<key>[,<key>]` (or `all`) plants it, as e2e/origin-effects.spec.ts's `KB_POISON` does. A poison plants the defect the case exists to catch, in the page, after
 * it is drawn (`plant`): a head pushed past the border, a key that does nothing, a close that really closes, a layer that takes no pointer. It never removes the card or skips the action, and the case fails at the assertion its comment names.
 * Every key is in `POISON_KEYS`: a key the run is given that is not there fails the run, so a misspelled poison cannot pass for a green case.
 */
const POISON_KEYS = ['heads-orbit', 'heads-catch', 'heads-ink', 'heads-ink-lift', 'heads-reel', 'heads-keys', 'heads-still', 'heads-picker', 'slog-type', 'slog-under', 'slog-badge', 'slog-anywhere', 'slog-sig', 'slog-room', 'slog-hold', 'slog-reload', 'slog-last', 'tune-covered', 'tune-keys', 'tune-chan-roll', 'tune-lock', 'tune-picture', 'tune-under', 'tune-fold', 'tune-reload', 'tune-hiss', 'ads-keys', 'ads-cover', 'ads-drag', 'ads-dodge', 'ads-hydra', 'ads-hydra-budget', 'ads-hint', 'ads-cta', 'ads-nothanks', 'ads-reload', 'present-box', 'present-box-wrap', 'present-open', 'present-shake', 'present-wrap', 'gift-gear', 'gift-card', 'gift-spring', 'gift-quiet', 'gift-spill', 'gift-returned', 'gift-reader', 'gift-axe', 'gift-fit', 'order', 'order-ads', 'axe', 'yws-offset'] as const;
const POISONED = new Set((process.env.KB_POISON ?? '').split(',').filter(Boolean));
for (const key of POISONED) if (key !== 'all' && !(POISON_KEYS as readonly string[]).includes(key) && !key.startsWith('season-two')) throw new Error(`KB_POISON names "${key}", which is no poison of e2e/season-two-cards.spec.ts: ${POISON_KEYS.join(', ')}`);
const poisoned = (key: string): boolean => { if (!(POISON_KEYS as readonly string[]).includes(key)) throw new Error(`poisoned('${key}'): not in POISON_KEYS`); return POISONED.has(key) || POISONED.has('all'); };
test.use({ bypassCSP: true });

const DESK = { width: 1280, height: 800 } as const;
const PHONE = { width: 390, height: 844 } as const;

/** The plays' ids, fixed so that a reload names the same play (a reader's memory is keyed by it). */
const PLAY = { heads: '00000000-0000-4000-8000-000000000a01', slog: '00000000-0000-4000-8000-000000000a02', tune: '00000000-0000-4000-8000-000000000a03', ads: '00000000-0000-4000-8000-000000000a04', present: '00000000-0000-4000-8000-000000000a05', curtains: '00000000-0000-4000-8000-000000000a06', fold: '00000000-0000-4000-8000-000000000a0b', hotbox: '00000000-0000-4000-8000-000000000a07', whoops: '00000000-0000-4000-8000-000000000a8', fab: '00000000-0000-4000-8000-000000000a09' } as const;

const WORDS = 'The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings. Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions. Thank you for reading, and good night.';
const TAG = 'THE-WORDS-OF-THE-SEASON-TWO-POST';
const SAID = `${TAG} ${WORDS}`;

interface Play { readonly card: string; readonly id: string; readonly layer?: number; readonly config?: Readonly<Record<string, unknown>>; readonly ends?: boolean }
interface Setup {
  readonly plays: readonly Play[];
  /** The post's words. */
  readonly words?: string;
  /** Posts above and below the card's, so a post has neighbors. */
  readonly neighbors?: number;
  /** Reactions on the post, by other players' characters: kind for each. */
  readonly reactions?: readonly string[];
  /** The post author's signature (BBCode), shown under the post inside its content area. */
  readonly signature?: string;
  /** The post's author edited it an hour after writing it, so the post shows "Last edited". */
  readonly edited?: boolean;
}

/** Plants a defect in the page when the case is poisoned that way: `fn` runs in the page with `arg`. */
const plant = async <A>(page: Page, key: string, fn: (arg: A) => void, arg: A): Promise<void> => { if (poisoned(key)) await page.evaluate(fn as never, arg as never); };

/** The post the cases read: the article that holds the words. */
const article = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: TAG }) }).last();
const grid = (page: Page) => article(page).locator('.kb-act-grid').first();
const area = (page: Page) => article(page).locator('.kb-act-main[data-kb-content-area]').first();

/** The page's sound is off, once for the page: an init script runs on every load, and one added on each `open` would stack. */
const quieted = new WeakSet<Page>();
function quiet(page: Page): void {
  if (quieted.has(page)) return;
  quieted.add(page);
  void page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
}

/** Seeds a thread with the post and its plays through the fake, and opens it in the app. Returns once the post is drawn. */
async function open(page: Page, setup: Setup, size: { width: number; height: number } = DESK, seed?: string) {
  await page.setViewportSize(size);
  quiet(page);
  /* `?seed=` is the e2e build's chance source (design section 2); none is the fixed default. */
  await page.goto(seed ? `/b/general?seed=${seed}` : '/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(({ plays, words, neighbors, reactions, signature, edited }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { characters } = w.__kbDemo;
    /* The author's signature is the owner's to set (a seed signs in as the owner for it, then back out). */
    if (signature) { fake.signInAs(w.__kbDemo.other); void fake.setProfile(characters.spritey, '', signature, 'default'); fake.signInAs(w.__kbDemo.me); }
    const made = fake.seed.thread('general', characters.spritey, 'Season Two', 'The thread the cards are on.');
    const filler = (n: number) => Array.from({ length: n }, (_, i) => fake.seed.post(made.thread, characters.spritey, `Neighbor post ${i + 1}: ${'ordinary words '.repeat(30)}`));
    filler(neighbors);
    const post = fake.seed.post(made.thread, characters.spritey, words);
    if (edited) fake.seed.edit(post, characters.spritey, words, { at: Date.now() + 3_600_000 });
    filler(neighbors);
    const caster = fake.seed.character(fake.seed.account('season-two-caster', { seasoned: true }), 'Casty', 'face');
    reactions.forEach((kind, i) => { const who = fake.seed.account(`reactor-${i}`, { seasoned: true }); fake.seed.react(who, fake.seed.character(who, `Reactor ${i}`, 'face'), post, kind); });
    plays.forEach((p, i) => {
      const end = p.ends ? { ends: new Date(Date.now() + 3 * 86_400_000).toISOString(), at: Date.now() } : {};
      fake.seed.card(caster, post, p.card, { layer: p.layer ?? i + 1, live: true, config: p.config ?? {}, message: 'Season Two', id: p.id, ...end });
    });
    return made.thread;
  }, { plays: setup.plays, words: setup.words ?? SAID, neighbors: setup.neighbors ?? 0, reactions: setup.reactions ?? [], signature: setup.signature ?? '', edited: setup.edited === true });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  await article(page).scrollIntoViewIfNeeded();
}

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Heads Will Roll */

const HEADS: Setup = { plays: [{ card: 'heads-will-roll', id: PLAY.heads }], reactions: ['thumbs-up', 'thumbs-up', 'fire'] };
const heads = (page: Page) => area(page).locator('.dw-hwr-head');
const headOf = (page: Page, kind: string) => area(page).locator(`.dw-hwr-head[data-head="k:${kind}"]`);
/* A head draws no count (its size is its count); its label says it: "<emoji> <count>, ...". */
const countOf = (head: Locator) => head.getAttribute('aria-label').then((l) => Number((l ?? '').split(',')[0]!.split(' ').at(-1)));

const orbitRun = (page: Page, ms: number) => sampleHeads(page, 'article:has(.dw-hwr) .kb-act-main[data-kb-content-area]', ms);

for (const [name, size] of [['desktop', DESK], ['phone', PHONE]] as const) {
  /**
   * Poison `heads-orbit`: one head held past the area's left border.
   */
  test(`Heads Will Roll: the heads orbit inside the content area and never past its borders, at ${name} width`, async ({ page }) => {
    await open(page, HEADS, size);
    await expect(heads(page)).toHaveCount(3);
    await settled(page, { loops: true });
    /* The defect: one head is held past the area's left border, painted after the card's own frame each frame. Fails at the worst-frame assertion. */
    await plant(page, 'heads-orbit', () => { const head = document.querySelector<HTMLElement>('article:has(.dw-hwr) .dw-hwr-head')!; const hold = () => { head.style.transform = 'translate(-60px, -10px)'; requestAnimationFrame(hold); }; requestAnimationFrame(hold); }, undefined);
    const run = await orbitRun(page, 3000);
    expect(run.heads).toBe(3);
    expect(run.frames, 'the run read many frames').toBeGreaterThan(30);
    expect(run.worst, 'the worst frame has no head past a border of the area (px)').toBeLessThanOrEqual(1);
    expect(run.moved, 'a head moved over the run (px)').toBeGreaterThan(3);
    const a = await borderBox(area(page));
    const ground = await borderBox(area(page).locator('.dw-hwr-ground'));
    expect(Math.abs(ground.left - a.left) + Math.abs(ground.right - a.right) + Math.abs(ground.top - a.top) + Math.abs(ground.bottom - a.bottom), 'the starfield fills the area').toBeLessThanOrEqual(6);
  });
}

/**
 * Poison `heads-catch`: a press on a head swallowed before the card hears it.
 */
test('Heads Will Roll: a click catches a head, and its count rises after the grace', async ({ page }) => {
  /* The page's clock is Playwright's, paused once the post is drawn (as e2e/hot-box.spec.ts does): the heads stand where they are for the press, and the five seconds of grace are run, not waited for. */
  await page.clock.install({ time: Date.now() });
  await open(page, HEADS);
  const head = headOf(page, 'thumbs-up');
  await expect(head).toBeVisible();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  expect(await countOf(head)).toBe(2);
  /* The defect: a press on a head is swallowed before the card hears it. Fails at "the catch is pending". */
  await plant(page, 'heads-catch', () => document.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('.dw-hwr-head')) e.stopImmediatePropagation(); }, true), undefined);
  /* The backend is asked for a reaction only after the grace: the fake's own `react`, counted as the page calls it. */
  await page.evaluate(() => { const fake = (globalThis as E2eWindow).__kbFake; const real = fake.react.bind(fake); const calls: number[] = []; (globalThis as { __kbReacts?: number[] }).__kbReacts = calls; fake.react = (...a: Parameters<typeof real>) => { calls.push(Date.now()); return real(...a); }; });
  const asked = () => page.evaluate(() => (globalThis as { __kbReacts?: number[] }).__kbReacts?.length ?? -1);
  const r = await borderBox(head);
  await page.mouse.click((r.left + r.right) / 2, (r.top + r.bottom) / 2);
  await expect(head, 'the catch is pending: it counts after the grace and can be undone').toHaveAttribute('data-pending', '');
  expect(await head.getAttribute('aria-label')).toContain('counting soon');
  expect(await asked(), 'the backend has not been asked yet: the reaction is held for the grace, as the row holds it').toBe(0);
  await page.clock.runFor(5000);
  await expect.poll(asked, { message: 'the reaction is sent after the grace (5 s)' }).toBe(1);
  await expect(head, 'and the head is the reader\'s own, no longer pending').not.toHaveAttribute('data-pending', '');
  await expect(head).toHaveAttribute('data-yours', '');
  expect(await countOf(head), 'the count is one more than it was').toBe(3);
});

/**
 * Heads Will Roll under Whoops! played after it: the heads are drawn over the ink, as the reactions row is, and a press on one catches it at once, with no scrub first. The ink
 * made the words inert while any line was covered, and the heads were inside them (Whoops! nested outside), so a head over the ink took no press until the ink was scrubbed away.
 * Nor does a press that starts on a head scrub the ink, dragged across it.
 * Poison `heads-ink`: the heads put back inside an inert element, as they were inside the ink's words. `heads-ink-lift`: the heads' layer not lifted over the ink (`data-kb-over-ink`), so a
 * press on a head starts a scrub too.
 */
/* Three layers of Whoops! over Heads Will Roll, played after it: enough ink that a line of the words is covered. */
const INKS: readonly Play[] = [2591, 202, 77].map((seed, i) => ({ card: 'whoops', id: `${PLAY.whoops}${i}`, layer: i + 1, config: { color: ['#19e3ff', '#ff3d7f', '#ffd23f'][i]!, seed } }));
test('Heads Will Roll under Whoops! ink: a press on a head catches it at once, and scrubs nothing', async ({ page }) => {
  await page.clock.install({ time: Date.now() });
  await open(page, { ...HEADS, plays: [...HEADS.plays, ...INKS] });
  await expect(area(page).locator('canvas.kb-whoops-ink').first(), 'the ink is on the post').toBeAttached({ timeout: 10_000 });
  /* Under the cover contract ("An obstacle blocks only what it sits on") the ink's words are never inert as a whole: the words it covers are drawn covered, and the press gate holds them. */
  await expect(area(page).locator('[data-kb-covered]').first(), 'the ink covers some of the words').toBeAttached({ timeout: 10_000 });
  await expect(area(page).locator('[data-kb-whoops-layout]'), 'the words are not inert as a whole').not.toHaveAttribute('inert', '');
  const head = headOf(page, 'thumbs-up');
  await expect(head).toBeVisible();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  const washed = () => area(page).locator('.kb-whoops').getAttribute('data-kb-washed');
  const before = await washed();
  /* The defect: the heads inside an inert element, as they were inside the ink's words. Fails at "the catch is pending". */
  await plant(page, 'heads-ink', () => document.querySelector('article:has(.dw-hwr) .dw-hwr')?.setAttribute('inert', ''), undefined);
  /* The defect: the heads' layer not lifted over the ink. Fails at "scrubbed none of the ink". */
  await plant(page, 'heads-ink-lift', () => document.querySelector('article:has(.dw-hwr) .dw-hwr-heads')?.removeAttribute('data-kb-over-ink'), undefined);
  /* A press on the head dragged across the ink: a stroke started there would wash a share the layers' numbers show. */
  const r = await borderBox(head);
  const [x, y] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(x + i * 15, y + (i % 2) * 20);
  await page.mouse.up();
  await expect(head, 'the catch is pending: the press reached the head through the ink').toHaveAttribute('data-pending', '');
  expect(await washed(), 'the press on the head, dragged across the ink, scrubbed none of it').toBe(before);
});

/**
 * A tap on the React head opens the picker and leaves it open. Opened at the press, the picker's dimmed page came up under the finger, and on a phone the tap's mouse events, sent after the
 * touch ends, landed on it and closed the picker: only a press held long enough to send no mouse events kept it open. Chromium sends those events to the element the touch began on, which hides
 * the defect, so the case sends them as WebKit does: the touch's own are cancelled and a click is made at the point, on whatever lies there once the touch has ended.
 * Poison `heads-picker`: the picker opened at the press, by a click sent on the React head as the finger goes down.
 */
test.describe('Heads Will Roll on a touch screen', () => {
  test.use({ isMobile: true, hasTouch: true });
  test('a tap on the React head opens the picker, and it stays open after the release', async ({ page }) => {
    await page.clock.install({ time: Date.now() });
    /* No reactions yet, so the React head is the only head and none passes in front of it. */
    await open(page, { ...HEADS, reactions: [] }, PHONE);
    const react = area(page).locator('.dw-hwr-head[data-react]');
    await expect(react).toBeVisible();
    await expect(area(page).locator('.dw-hwr-head')).toHaveCount(1);
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    /* Where the sheet's top will sit depends on the sheet's height, which depends on the fonts the machine has (CI's phone sheet is about 39px taller than a developer's). So it is measured first: the picker is opened once by a click
       (no touch), its top read, and it is closed by Escape. The head is then placed by measure, above the sheet, where the dimmed page is and the tap's mouse events land on what is under the finger. */
    await react.click();
    await page.clock.runFor(1000);
    const sheet = await page.locator('.kb-picker').evaluate((el) => el.getBoundingClientRect().top);
    await page.keyboard.press('Escape');
    await page.clock.runFor(1000);
    await expect(page.getByRole('dialog', { name: /^React to / }), 'the measuring picker is closed again').toBeHidden();
    /* Half way to the sheet's top, but not under the page's toolbar. scrollIntoView stops at the root's scroll-padding, which holds the toolbar clear (design 2026-12-06-browser-toolbar-design, section 8), so the back-scroll is by measure. */
    await react.evaluate((el, want) => { el.scrollIntoView({ block: 'start' }); window.scrollBy(0, el.getBoundingClientRect().top - want); }, Math.max(24, sheet / 2 - 20));
    const r = await borderBox(react);
    const at = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-react]') !== null, at), 'the React head is under the finger').toBe(true);
    expect(at.y, `the finger is well above the sheet's top (${sheet})`).toBeLessThan(sheet - 20);
    /* The defect: the picker opens at the press. Fails at "the picker is still open after the tap". */
    await plant(page, 'heads-picker', () => document.addEventListener('pointerdown', (e) => { const h = (e.target as Element).closest<HTMLElement>('.dw-hwr-head[data-react]'); if (h) h.click(); }, true), undefined);
    /* WebKit's tap: the touch, then its mouse events hit-tested at the point. A cancelled touchend sends none of Chromium's own. */
    await page.evaluate(() => document.addEventListener('touchend', (e) => e.preventDefault(), { capture: true, passive: false, once: true }));
    await page.touchscreen.tap(at.x, at.y);
    await page.mouse.click(at.x, at.y);
    await page.clock.runFor(1000);
    const sheetTop = await page.locator('.kb-picker').evaluate((el) => el.getBoundingClientRect().top).catch(() => Infinity);
    expect(sheetTop, 'the case is a tap on the dimmed page, outside the picker').toBeGreaterThan(at.y);
    await expect(page.getByRole('dialog', { name: /^React to / }), 'the picker is still open after the tap').toBeVisible();
  });
});

/**
 * Every head, the React head too, is a real button in the tab order, so a reader who cannot aim at a small, moving head reaches it by keys (the axe case lets `target-size` go on the heads for that reason).
 * Poison `heads-keys`: a head taken out of the tab order. `heads-reel`: Enter on a head swallowed before the card hears it.
 */
test('Heads Will Roll: Tab reaches a head, Enter reels it in and the reaction lands after the reel', async ({ page }) => {
  await open(page, HEADS);
  await expect(heads(page)).toHaveCount(3);
  /* The defect: a head taken out of the tab order. Fails at "every head is a button in the tab order". */
  await plant(page, 'heads-keys', () => document.querySelector('.dw-hwr-head')?.setAttribute('tabindex', '-1'), undefined);
  const keyable = await area(page).locator('.dw-hwr-head').evaluateAll((all) => all.map((h) => h.tagName === 'BUTTON' && (h as HTMLButtonElement).tabIndex >= 0 && !(h as HTMLButtonElement).disabled));
  expect(keyable.length, 'heads to check').toBeGreaterThan(0);
  expect(keyable, 'every head is a button in the tab order').toEqual(keyable.map(() => true));
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  let focused = '';
  for (let i = 0; i < 120 && focused === ''; i++) {
    await page.keyboard.press('Tab');
    focused = await page.evaluate(() => { const a = document.activeElement; return a?.classList.contains('dw-hwr-head') ? (a.getAttribute('data-head') ?? '') : ''; });
  }
  expect(focused, 'a Tab reached a head').not.toBe('');
  const head = area(page).locator(`.dw-hwr-head[data-head="${focused}"]`);
  expect(focused, 'the heaviest head is first in the tab order').toBe('k:thumbs-up');
  const before = await countOf(head);
  /* The defect: Enter on a head never reaches the card. Fails at "a bar shows the reel". */
  await plant(page, 'heads-reel', () => document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as Element).closest('.dw-hwr-head')) { e.stopImmediatePropagation(); e.preventDefault(); } }, true), undefined);
  await page.keyboard.press('Enter');
  await expect(area(page).locator('.dw-hwr-reel'), 'a bar shows the reel').toBeVisible();
  expect(await countOf(head), 'nothing lands at the press').toBe(before);
  await expect.poll(() => head.getAttribute('data-pending'), { message: 'the reaction is taken after the reel', timeout: 6000 }).not.toBeNull();
  await expect(head, 'and is the reader\'s own after the grace').toHaveAttribute('data-yours', '', { timeout: 12_000 });
  expect(await countOf(head), 'one more than it was').toBe(before + 1);
});

test.describe('Heads Will Roll under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  /**
   * Poison `heads-still`: heads that keep moving under reduced motion.
   */
  test('the heads stand still, inside the area', async ({ page }) => {
    await open(page, HEADS);
    await expect(heads(page)).toHaveCount(3);
    await settled(page, { loops: true });
    /* The defect: the heads keep gliding under reduced motion. Fails at "no head moved". The run is 1.5 seconds, inside the 10 between set-downs. */
    await plant(page, 'heads-still', () => { const t0 = performance.now(); const sway = () => { document.querySelectorAll<HTMLElement>('article:has(.dw-hwr) .dw-hwr-head').forEach((h, i) => { h.style.transform = `translate(${120 + i * 40 + 30 * Math.sin((performance.now() - t0) / 200)}px, 60px)`; }); requestAnimationFrame(sway); }; requestAnimationFrame(sway); }, undefined);
    const run = await orbitRun(page, 1500);
    expect(run.moved, 'no head moved (px)').toBeLessThanOrEqual(0.5);
    expect(run.worst, 'and they stand inside the area').toBeLessThanOrEqual(1);
  });
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Console Slog */

const SLOG: Setup = { plays: [{ card: 'console-slog', id: PLAY.slog }] };
/** The same post with a signature under it, inside its content area: words the monitor does not own. */
const SIGNED: Setup = { ...SLOG, signature: 'SIGNATURE-WORDS' };
const slogBar = (page: Page) => area(page).locator('.dw-slog-bar');
const out = (page: Page) => area(page).locator('[data-kb-slog-out]');
/** The characters the terminal has typed: its output, less the hidden rest and the cursor. */
const typed = (page: Page) => slogTyped(out(page));
const totalOf = (page: Page) => out(page).evaluate((el) => (el.textContent ?? '').length);

/**
 * Poison `slog-type`: a press that types two characters.
 */
test('Console Slog: key presses type the post, a faster rhythm types more a press', async ({ page }) => {
  await open(page, SLOG);
  await expect(slogBar(page)).toBeVisible();
  expect(await typed(page), 'nothing is typed at first').toBe(0);
  await slogBar(page).focus();
  /* The defect: a press types two characters (the key is heard twice). Fails at "one press types one character". */
  await plant(page, 'slog-type', () => { let again = false; document.addEventListener('keydown', (e) => { if (again || !e.isTrusted || !(e.target as Element).closest('.dw-slog-bar')) return; again = true; e.target!.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true })); again = false; }, true); }, undefined);
  await page.keyboard.press('a');
  await expect.poll(() => typed(page), { message: 'one press types one character' }).toBe(1);
  for (let i = 0; i < 39; i++) await page.keyboard.press('s');
  const after = await typed(page);
  expect(after, '40 presses in rhythm type more than 40 characters: a press is worth more as it is kept up').toBeGreaterThan(41);
  expect(after, 'and not the whole post yet').toBeLessThan(SAID.length);
  expect(await area(page).locator('.dw-slog-ground').isVisible(), 'the terminal is still up').toBe(true);
});

/**
 * Poison `slog-under`: the terminal's padding taken off, so its words run to the area's border and under the bezel.
 */
for (const [name, size] of [['a thread\'s width', DESK], ['390 px', PHONE]] as const) {
  test(`Console Slog: no typed character lies under the bezel, at ${name}`, async ({ page }) => {
    await open(page, SLOG, size);
    await expect(slogBar(page)).toBeVisible();
    await slogBar(page).focus();
    await plant(page, 'slog-under', () => { for (const t of document.querySelectorAll<HTMLElement>('.dw-slog-term')) t.style.setProperty('padding', '0', 'important'); }, undefined);
    for (let i = 0; i < 60; i++) await page.keyboard.press('s');
    const typedChars = await typed(page);
    expect(typedChars, 'a long stretch is typed, over several lines').toBeGreaterThan(80);
    /* Every character's own box, against the area's padding box less the bezel's widths (16 at the top and sides, 30 at the foot). */
    const worst = await area(page).evaluate((el, edge) => {
      const a = el.getBoundingClientRect();
      const box = { left: a.left + el.clientLeft + edge.side, top: a.top + el.clientTop + edge.top, right: a.left + el.clientLeft + el.clientWidth - edge.side, bottom: a.top + el.clientTop + el.clientHeight - edge.foot };
      const shown = el.querySelector('[data-kb-slog-shown]')!;
      const walk = document.createTreeWalker(shown, NodeFilter.SHOW_TEXT);
      let past = 0;
      let seen = 0;
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const text = n.nodeValue ?? '';
        for (let i = 0; i < text.length; i++) {
          if (text[i]!.trim() === '') continue;
          const range = document.createRange();
          range.setStart(n, i);
          range.setEnd(n, i + 1);
          for (const r of range.getClientRects()) { seen++; past = Math.max(past, box.left - r.left, box.top - r.top, r.right - box.right, r.bottom - box.bottom); }
        }
      }
      return { past, seen };
    }, MONITOR.edge);
    expect(worst.seen, 'the characters were measured').toBeGreaterThan(40);
    expect(worst.past, 'no character lies outside the screen the bezel leaves (px past it)').toBeLessThanOrEqual(0.5);
  });
}

/**
 * Poison `slog-badge`: the badge's picture moved to the foot's left corner, under the engine's "+ React" chip (where it was when it was part of the bezel).
 */
for (const [name, size] of [['a thread\'s width', DESK], ['390 px', PHONE]] as const) {
  test(`Console Slog: the badge is centered on the area's width and clear of the React chip, at ${name}`, async ({ page }) => {
    await open(page, SLOG, size);
    await expect(slogBar(page)).toBeVisible();
    /* The defect: the badge sits at the foot's left, where the chip is. Fails at "does not touch the React chip". */
    await plant(page, 'slog-badge', () => { for (const b of document.querySelectorAll<HTMLElement>('.dw-slog-badge')) b.style.setProperty('left', '8px'); }, undefined);
    const badge = await borderBox(area(page).locator('.dw-slog-badge'));
    const box = await padBox(area(page));
    const chip = await borderBox(article(page).locator('.kb-react-button').first());
    const apart = badge.right <= chip.left || chip.right <= badge.left || badge.bottom <= chip.top || chip.bottom <= badge.top;
    expect(apart, `the badge (${JSON.stringify(badge)}) does not touch the React chip (${JSON.stringify(chip)})`).toBe(true);
    expect(Math.abs((badge.left + badge.right) / 2 - (box.left + box.right) / 2), 'the badge is centered on the area (px off)').toBeLessThanOrEqual(1);
    expect(badge.right - badge.left, 'the badge keeps its size').toBeCloseTo(BADGE.w, 1);
  });
}

/**
 * Poison `slog-anywhere`: a press on the area outside the terminal stopped before it is heard (the case's foot, badge, power button and edge are dead again).
 * Poison `slog-sig`: the old behavior, the mousedown on the post's own words in the area is stopped (the signature cannot be selected by a drag).
 */
for (const [name, size] of [['a thread\'s width', DESK], ['390 px', PHONE]] as const) {
  test(`Console Slog: a press anywhere on the monitor types, and Tab still leaves it, at ${name}`, async ({ page }) => {
    await open(page, SIGNED, size);
    await expect(slogBar(page)).toBeVisible();
    await expect(area(page).locator('.kb-signature'), 'the post has its signature, inside the area').toBeVisible();
    /* The area high in the viewport, clear of the fixed bars at its bottom. */
    await area(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await frames(page, 2);
    /* The defect: a press on the area outside the terminal never reaches the monitor's own listener. Fails at the first press ("types one character"). */
    await plant(page, 'slog-anywhere', () => { for (const a of document.querySelectorAll('.kb-act-main[data-kb-content-area]')) a.addEventListener('pointerdown', (e) => { if (!(e.target as Element).closest('.dw-slog-term')) e.stopImmediatePropagation(); }, true); }, undefined);
    /* The defect: the mousedown on the post's own words in the area is stopped, so a drag across them selects nothing. Fails at "the drag selects the signature". */
    await plant(page, 'slog-sig', () => { for (const a of document.querySelectorAll('.kb-act-main[data-kb-content-area]')) { a.addEventListener('mousedown', (e) => { if ((e.target as Element).closest('.kb-signature')) e.preventDefault(); }); } }, undefined);
    const box = await padBox(area(page));
    const host = await borderBox(area(page).locator('.dw-slog'));
    const { drive } = MONITOR;
    /* The button is in the foot's right corner piece, right of the drive lamp (art/bezel.webp: the lamps at 58 and 44, the button at 24 from the right, all 13 from the bottom). */
    const screenBottom = box.bottom - MONITOR.edge.foot;
    const points = {
      'the badge': { x: (box.left + box.right) / 2, y: box.bottom - BADGE.bottom },
      'the power button': { x: box.right - (drive.right - 34), y: box.bottom - drive.bottom },
      'the lower screen': { x: (box.left + box.right) / 2, y: Math.max(host.bottom + 4, screenBottom - 12) },
      'the case\'s left edge': { x: box.left + 8, y: (box.top + box.bottom) / 2 },
    };
    expect(points['the lower screen'].y, 'the lower screen is on the screen, below the host or at its foot').toBeLessThan(screenBottom);
    let count = 0;
    expect(await typed(page), 'nothing is typed at first').toBe(0);
    for (const [where, at] of Object.entries(points)) {
      /* A pause past the rhythm, so each press is worth one character. */
      await page.waitForTimeout(700);
      await page.mouse.click(at.x, at.y);
      count++;
      await expect.poll(() => typed(page), { message: `a press on ${where} (${Math.round(at.x)}, ${Math.round(at.y)}) types one character` }).toBe(count);
      /* The browser's own mousedown must not take focus from the prompt bar: the next key types, with no focus by hand. */
      await page.waitForTimeout(700);
      await page.keyboard.press('k');
      count++;
      await expect.poll(() => typed(page), { message: `a key right after a click on ${where} types one more character` }).toBe(count);
    }
    await frames(page, 4);
    expect(await typed(page), 'and no more').toBe(count);
    /* The post's own words in the area are its own: a drag across the signature selects its words and types nothing. */
    const sig = await borderBox(area(page).locator('.kb-signature'));
    await page.evaluate(() => getSelection()?.removeAllRanges());
    const y = (sig.top + sig.bottom) / 2;
    await page.mouse.move(sig.left + 1, y);
    await page.mouse.down();
    await page.mouse.move(Math.min(sig.right - 1, sig.left + 400), y, { steps: 8 });
    await page.mouse.up();
    expect(await page.evaluate(() => getSelection()?.toString() ?? ''), 'the drag selects the signature\'s words').toContain('SIGNATURE-WORDS');
    await frames(page, 4);
    expect(await typed(page), 'and the drag types nothing').toBe(count);
    /* The way out: Tab from the focus the clicks left (the prompt bar) leaves the terminal. */
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('.dw-slog-term') ?? null), 'Tab leaves the terminal').toBeNull();
  });
}

/**
 * Poison `slog-room`: the area without the room (issue #1806): its mark is taken off (the ink is drawn under it), so the signature and the "Last edited" line sit under the case's foot again.
 * The words are the post's, in the content area after the terminal; they are on the screen, clear of the case, readable on its black in the light board and the dark one, and a drag still selects them.
 */
const SIGNED_EDITED: Setup = { ...SIGNED, edited: true };
/** WCAG's contrast of two `#rrggbb` or `rgb()` colors. */
const channels = (c: string): number[] => (c.startsWith('#') ? [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) : (c.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number));
const lum = ([r, g, b]: number[]): number => { const f = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!); };
const contrastOf = (a: string, b: string): number => { const [x, y] = [lum(channels(a)), lum(channels(b))]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** What a block of the post's other words is on the screen: where its words are (every line box of its text) and its ink against the terminal's ground. (A point-on-the-word hit test is not here: the case's layers take no pointer, so it could never find one.) */
const wordsOn = (block: Locator) => block.evaluate((el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0);
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let node = walk.nextNode();
  while (node && !/\S/u.test(node.nodeValue ?? '')) node = walk.nextNode();
  const host = el.closest('[data-kb-content-area]')!.querySelector('.dw-slog')!;
  return {
    rects: rects.map((r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom })),
    color: getComputedStyle(node?.parentElement ?? el).color,
    ground: getComputedStyle(host).getPropertyValue('--dw-slog-ground').trim(),
  };
});
for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [['a thread\'s width', DESK], ['390 px', PHONE]] as const) {
    test(`Console Slog: the signature and the Last edited line sit on the screen, clear of the case and readable, in the ${scheme} theme, at ${name}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await open(page, SIGNED_EDITED, size);
      await expect(slogBar(page)).toBeVisible();
      await expect(area(page).locator('.kb-signature')).toBeVisible();
      await expect(area(page).locator('.kb-post-edited'), 'the post shows "Last edited"').toBeVisible();
      await area(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
      await frames(page, 3);
      /* The defect: the area without the room and without the bright ink, as on main before the room. Fails at "above the case's foot" (and, in the light theme, at the contrast). */
      await plant(page, 'slog-room', () => { for (const a of document.querySelectorAll('.kb-act-main[data-kb-content-area]')) { a.removeAttribute('data-dw-slog-room'); } }, undefined);
      await frames(page, 3);
      const box = await padBox(area(page));
      for (const [what, selector] of [['the signature', '.kb-signature'], ['the Last edited line', '.kb-post-edited']] as const) {
        const w = await wordsOn(area(page).locator(selector));
        expect(w.rects.length, `${what} has words`).toBeGreaterThan(0);
        for (const r of w.rects) {
          expect(r.bottom, `${what}'s words end above the case's foot (the area ends at ${box.bottom}, the foot is ${MONITOR.edge.foot} px)`).toBeLessThanOrEqual(box.bottom - MONITOR.edge.foot + 0.5);
          expect(r.left, `${what}'s words are inside the left edge`).toBeGreaterThanOrEqual(box.left + MONITOR.edge.side - 0.5);
          expect(r.right, `${what}'s words are inside the right edge`).toBeLessThanOrEqual(box.right - MONITOR.edge.side + 0.5);
        }
        const ratio = contrastOf(w.color, w.ground);
        console.log(`slog-room ${scheme} ${size.width}: ${what} ${w.color} on ${w.ground} = ${ratio.toFixed(2)}`);
        expect(ratio, `${what}'s ink (${w.color}) on the terminal's ground (${w.ground})`).toBeGreaterThanOrEqual(4.5);
      }
      /* Still the post's own words: a drag across the signature selects it, and types nothing. */
      const sig = await borderBox(area(page).locator('.kb-signature'));
      const y = (sig.top + sig.bottom) / 2;
      await page.evaluate(() => getSelection()?.removeAllRanges());
      await page.mouse.move(sig.left + 1, y);
      await page.mouse.down();
      await page.mouse.move(Math.min(sig.right - 1, sig.left + 400), y, { steps: 8 });
      await page.mouse.up();
      expect(await page.evaluate(() => getSelection()?.toString() ?? ''), 'the drag selects the signature\'s words').toContain('SIGNATURE-WORDS');
      await frames(page, 3);
      expect(await typed(page), 'and types nothing').toBe(0);
    });
  }
}

/**
 * Console Slog with Feelin' Fab on the same post (issue #1806, the owner's answer): the engine's bright-ink mark has one owner, Feelin' Fab, which sets and clears it on setup and on
 * every board change, so Console Slog draws its own ink under its own mark. The signature is still the bright ink on the terminal's black in the light theme. Poison `slog-room`
 * (the room taken off) turns it red as above. Where the two stack in this world Fab's host does not paint the body (it is not `data-kb-bleed`, so it marks and clears nothing), so this case
 * was already green before the fix: it guards the stacked arrangement, and the clash itself is held by Effect.test.tsx (Fab's mark and release on the room's area).
 */
test('Console Slog with Feelin\' Fab on the post: the signature is still readable on the screen in the light theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, { ...SIGNED, plays: [...SLOG.plays, { card: 'feelin-fab', id: PLAY.fab }] });
  await expect(slogBar(page)).toBeVisible();
  /* The board changes under both cards (the theme, and the player's brighter-effects setting on and off again): Feelin' Fab reads its band again and marks or clears the engine's shared ink for it each time. */
  await page.emulateMedia({ colorScheme: 'light' });
  await frames(page, 3);
  await page.evaluate(() => document.documentElement.setAttribute('data-kb-effects', 'bright'));
  await frames(page, 5);
  await page.evaluate(() => document.documentElement.removeAttribute('data-kb-effects'));
  await frames(page, 5);
  await expect(article(page).locator('[data-kb-fab]'), "Feelin' Fab is drawn on the post").toHaveCount(1);
  await area(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await frames(page, 10);
  await plant(page, 'slog-room', () => { for (const a of document.querySelectorAll('.kb-act-main[data-kb-content-area]')) a.removeAttribute('data-dw-slog-room'); }, undefined);
  await frames(page, 3);
  expect(await area(page).evaluate((el) => el.hasAttribute('data-dw-slog-room')), 'the room is still marked with Fab beside it').toBe(true);
  const w = await wordsOn(area(page).locator('.kb-signature'));
  expect(w.rects.length, 'the signature has words').toBeGreaterThan(0);
  const ratio = contrastOf(w.color, w.ground);
  console.log(`slog+fab light: signature ${w.color} on ${w.ground} = ${ratio.toFixed(2)}`);
  expect(ratio, `the signature's ink (${w.color}) on the terminal's ground (${w.ground})`).toBeGreaterThanOrEqual(4.5);
});

/**
 * Poison `slog-hold`: a held key's repeats arriving as fresh presses.
 */
test('Console Slog: a held key types one character', async ({ page }) => {
  await open(page, SLOG);
  await slogBar(page).focus();
  /* The defect: a held key's repeats arrive as fresh presses (the repeat flag is stripped). Fails at "the repeats typed nothing" (or the first count). */
  await plant(page, 'slog-hold', () => document.addEventListener('keydown', (e) => { if (e.repeat && e.isTrusted) { e.stopImmediatePropagation(); e.target!.dispatchEvent(new KeyboardEvent('keydown', { key: e.key, bubbles: true })); } }, true), undefined);
  await page.keyboard.down('a');
  for (let i = 0; i < 12; i++) await page.keyboard.down('a');
  await page.keyboard.up('a');
  await expect.poll(() => typed(page)).toBeGreaterThanOrEqual(1);
  await frames(page, 4);
  expect(await typed(page), 'the repeats typed nothing').toBe(1);
});

/**
 * Poison `slog-reload`: the browser's storage cleared before the reload.
 */
test('Console Slog: a reload keeps the place', async ({ page }) => {
  await open(page, SLOG);
  await slogBar(page).focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press('k');
  const was = await typed(page);
  expect(was).toBeGreaterThan(12);
  /* The write follows the press (an effect); the page keeps it in the browser's storage under the play. */
  await expect.poll(() => page.evaluate((id) => localStorage.getItem(`kb-reader:${id}`), PLAY.slog)).toContain('shown');
  /* The defect: the place is lost to the reload (the browser's storage is cleared). Fails at "picks up where the reader left it". */
  await plant(page, 'slog-reload', () => localStorage.clear(), undefined);
  await page.reload();
  await open(page, SLOG);
  await expect(slogBar(page)).toBeVisible();
  expect(await typed(page), 'the terminal picks up where the reader left it').toBe(was);
});

/**
 * Poison `slog-last`: a last character that does not release the reader.
 */
test('Console Slog: the last character shows the post', async ({ page }) => {
  await open(page, SLOG);
  await slogBar(page).focus();
  const total = await totalOf(page);
  expect(total, 'the terminal holds the whole post').toBeGreaterThanOrEqual(SAID.length);
  /* The defect: the last character does not release the reader (the backend refuses). Fails at "the terminal goes". */
  await plant(page, 'slog-last', () => { (globalThis as unknown as E2eWindow).__kbFake.releaseEffect = async () => ({ ok: false as const, error: 'refused' }); }, undefined);
  for (let i = 0; i < 400 && (await area(page).locator('[data-kb-slog]').count()) > 0; i++) {
    await page.keyboard.press('x');
    if (i % 20 === 19) await frames(page, 2);
  }
  await expect(area(page).locator('[data-kb-slog]'), 'the terminal goes').toHaveCount(0);
  await expect(area(page).locator('.kb-bb').first()).toContainText('Thank you for reading, and good night.');
  expect(await area(page).locator('.dw-slog-ground').count()).toBe(0);
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Tune It Out */

const TUNE: Setup = { plays: [{ card: 'tune-it-out', id: PLAY.tune }], neighbors: 1 };
const cover = (page: Page) => article(page).locator('.kb-row-cover');
const set = (page: Page) => cover(page).locator('.dw-tune');
const fine = (page: Page) => set(page).getByRole('slider', { name: 'Fine tuning' });
const holdDial = (page: Page) => set(page).getByRole('slider', { name: 'Vertical hold' });

/**
 * Poison `tune-covered`: the row's inert marks taken off.
 */
test('Tune It Out: the row is covered and inert, and a Tab stays in the set', async ({ page }) => {
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  /* The defect: the row under the set is left pressable (its inert marks are taken off as they are put on). Fails at "everything of the row but the cover is inert". */
  await plant(page, 'tune-covered', () => { const g = document.querySelector('.kb-act-grid:has(.dw-tune)')!; const free = () => g.querySelectorAll(':scope > [inert]').forEach((k) => k.removeAttribute('inert')); free(); new MutationObserver(free).observe(g, { attributes: true, subtree: false, childList: true }); }, undefined);
  await frames(page);
  const g = await borderBox(grid(page));
  const c = await borderBox(cover(page));
  expect(Math.abs(c.left - g.left) + Math.abs(c.top - g.top) + Math.abs(c.right - g.right) + Math.abs(c.bottom - g.bottom), 'the set is the row\'s own size').toBeLessThanOrEqual(4);
  /* The postbit is the post's own, not the copy in the set's picture. */
  const points = await grid(page).evaluate((g) => {
    const mid = (r: DOMRect) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2] as const;
    const own = [...g.querySelectorAll('.kb-postbit')].find((p) => p.closest('.kb-row-cover') === null)!;
    return { row: mid(g.getBoundingClientRect()), postbit: mid(own.getBoundingClientRect()) };
  });
  for (const [what, at] of [['the middle of the row', points.row], ['the postbit', points.postbit]] as const) {
    const found = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.dw-tune') !== null, at);
    expect(found, `a pointer finds the set over ${what}`).toBe(true);
  }
  expect(await grid(page).evaluate((el) => [...el.children].filter((k) => !k.classList.contains('kb-row-cover')).every((k) => k.hasAttribute('inert'))), 'everything of the row but the cover is inert').toBe(true);
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const seen = new Set<string>();
  for (let i = 0; i < 90; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => {
      const a = document.activeElement;
      return { under: a?.closest('.kb-act-grid')?.textContent?.includes('THE-WORDS-OF-THE-SEASON-TWO-POST') === true && a?.closest('.kb-row-cover') === null, dial: a?.getAttribute('role') === 'slider' ? a.getAttribute('aria-label') : null };
    });
    expect(at.under, `a Tab reached something of the covered post (press ${i + 1})`).toBe(false);
    if (at.dial) seen.add(at.dial);
  }
  expect([...seen].sort(), 'both dials are in the tab order').toEqual(['Fine tuning', 'Vertical hold']);
});

/**
 * Poison `tune-keys`: a dial that does not hear the right arrow.
 */
test('Tune It Out: arrow keys turn each dial, and the snow and the roll change with them', async ({ page }) => {
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  /* The defect: a dial does not hear the arrow keys. Fails at "an arrow is one step". */
  await plant(page, 'tune-keys', () => document.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' && (e.target as Element).getAttribute('role') === 'slider') e.stopImmediatePropagation(); }, true), undefined);
  const kept = (await keptSet(page, PLAY.tune))!;
  /* The snow's level as the set says it (`--dw-snow`, which the opacity follows through a transition), so a read is never caught mid-fade. */
  const snowOpacity = () => set(page).locator('.dw-tune-snow').evaluate((el) => Number((el as HTMLElement).style.getPropertyValue('--dw-snow')));
  /* A step: each arrow is one step of the dial, a page key five. */
  await fine(page).focus();
  await page.keyboard.press('Home');
  expect(await dialAt(fine(page))).toBe(0);
  await page.keyboard.press('ArrowRight');
  expect(await dialAt(fine(page)), 'an arrow is one step').toBeCloseTo(DIAL_STEP, 3);
  await page.keyboard.press('PageUp');
  expect(await dialAt(fine(page)), 'a page key is five').toBeCloseTo(6 * DIAL_STEP, 3);
  await page.keyboard.press('ArrowLeft');
  expect(await dialAt(fine(page))).toBeCloseTo(5 * DIAL_STEP, 3);
  await holdDial(page).focus();
  await page.keyboard.press('End');
  expect(await dialAt(holdDial(page))).toBe(1);
  await page.keyboard.press('ArrowDown');
  expect(await dialAt(holdDial(page)), 'the hold turns by the same step').toBeCloseTo(1 - DIAL_STEP, 3);
  /* The snow is the fine tuning's: thick far from the station, thin on it. The roll is the hold's: its words go from rolling to steady. */
  /* "Far" is far from the station and from every channel too: near a channel the picture comes through and the snow thins, whatever the station. The
     point on the fine tuning farthest from all of them (the station's random, so an end of the dial can sit on a channel). */
  const marks = [kept.station.x, ...kept.channels.map((c) => c.x)];
  const far = Array.from({ length: 101 }, (_, i) => i / 100).reduce((best, x) => (Math.min(...marks.map((m) => Math.abs(m - x))) > Math.min(...marks.map((m) => Math.abs(m - best))) ? x : best), 0);
  await turnDialTo(page, fine(page), far);
  await frames(page, 2);
  const farText = await fine(page).getAttribute('aria-valuetext');
  const farSnow = await snowOpacity();
  await turnDialTo(page, fine(page), kept.station.x);
  await expect.poll(snowOpacity, { message: 'on the station the snow thins' }).toBeLessThan(farSnow - 0.2);
  const nearText = await fine(page).getAttribute('aria-valuetext');
  const nearSnow = await snowOpacity();
  expect(nearText, 'the fine tuning\'s words change with it').not.toBe(farText);
  expect(nearSnow, 'the snow is thinner on the station than far from it').toBeLessThan(farSnow - 0.2);
  const farY = kept.station.y > 0.5 ? 0 : 1;
  await holdDial(page).focus();
  await page.keyboard.press(farY === 0 ? 'Home' : 'End');
  const rollFar = await holdDial(page).getAttribute('aria-valuetext');
  await turnDialTo(page, holdDial(page), kept.station.y);
  const rollNear = await holdDial(page).getAttribute('aria-valuetext');
  expect(rollNear, 'the vertical hold\'s words change with it').not.toBe(rollFar);
  expect(rollNear?.toLowerCase(), 'on the station the picture is steady').toContain('steady');
  /* Each dial is readable whatever the other is: the first still says what it says. */
  expect(await fine(page).getAttribute('aria-valuetext')).toContain('clear');
});

/**
 * Poison `tune-chan-roll`: the channel's strip put back to the top every few milliseconds and after each frame's own write, so its picture never rolls.
 */
test('Tune It Out: another channel rolls with the hold, and steadies on its own station', async ({ page }) => {
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  /* The stations are the reader's dice, and a channel's x can sit on the post's (a channel is kept away from the post on the plane, not on each dial). So the set is
     given known stations, its first channel standing clear of the post and of the others on the fine tuning, and the page is loaded again to read them. */
  const dealt = (await page.evaluate((id) => JSON.parse(localStorage.getItem(`kb-reader:${id}`) ?? 'null') as { deal?: string[] } | null, PLAY.tune))?.deal;
  const chan = { x: 0.2, y: 0.3 };
  await page.evaluate(([id, seeded]) => localStorage.setItem(`kb-reader:${id}`, seeded), [PLAY.tune, JSON.stringify({ station: { x: 0.85, y: 0.5 }, dials: { x: 0.5, y: 0.5 }, channels: [chan, { x: 0.45, y: 0.8 }, { x: 0.65, y: 0.2 }], ...(dealt ? { deal: dealt } : {}) })] as const);
  await page.reload();
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  expect((await keptSet(page, PLAY.tune))?.channels[0], 'the set reads the stations it was given').toEqual(chan);
  /* The defect: the channel's strip never leaves the top. Fails at "the channel's picture rolls". */
  await plant(page, 'tune-chan-roll', () => { const home = () => { const r = document.querySelector('.dw-tune-chan-roll'); if (r) r.scrollTop = 0; }; setInterval(home, 5); const again = () => { home(); requestAnimationFrame(again); }; requestAnimationFrame(again); }, undefined);
  const strip = set(page).locator('.dw-tune-chan-roll');
  /* The scroll over a stretch of frames: how far the strip moved, as the least and the most it stood at. */
  const spread = async (): Promise<number> => {
    const seen: number[] = [];
    for (let i = 0; i < 12; i++) { seen.push(await strip.evaluate((el) => el.scrollTop)); await frames(page, 2); }
    return Math.max(...seen) - Math.min(...seen);
  };
  /* The fine tuning on the channel puts its picture on the screen (the snow thins); the hold far from the channel's own rolls it. */
  await turnDialTo(page, fine(page), chan.x);
  await expect.poll(() => strip.evaluate((el) => getComputedStyle(el).display), { message: 'the channel\'s picture is on the screen' }).not.toBe('none');
  await turnDialTo(page, holdDial(page), chan.y > 0.5 ? 0 : 1);
  await expect.poll(spread, { message: 'the channel\'s picture rolls', timeout: 10_000 }).toBeGreaterThan(8);
  /* The hold on the channel's own: the picture stands where it is. */
  await turnDialTo(page, holdDial(page), chan.y);
  expect((await holdDial(page).getAttribute('aria-valuetext'))?.toLowerCase(), 'on the channel the hold says steady').toContain('steady');
  await frames(page, 4);
  expect(await spread(), 'on the channel\'s own hold its picture stays put').toBeLessThanOrEqual(3);
  /* The picture is a clip's or a drawn channel's, and its copy in the second frame is drawn from it: the copy has a pixel that is not black once it plays. */
  await expect.poll(() => set(page).locator('canvas.dw-tune-chan-copy').evaluate((c) => {
    const k = c as HTMLCanvasElement;
    const d = k.getContext('2d')!.getImageData(0, 0, k.width, k.height).data;
    for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! > 30) return true;
    return false;
  }), { message: 'the copy in the second frame holds a picture', timeout: 15_000 }).toBe(true);
});

/**
 * Poison `tune-hiss`: a looping source's start does nothing, so the hiss never plays.
 */
test('Tune It Out: the hiss plays when the post was in view before the first gesture', async ({ page }) => {
  /* Each looping source started, and the gain node it connects to, are written down before the page's own code runs. */
  await page.addInitScript(() => {
    const w = globalThis as unknown as { __loops: { gain: GainNode | null }[] };
    w.__loops = [];
    const started = new Map<AudioBufferSourceNode, { gain: GainNode | null }>();
    const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => unknown;
    AudioNode.prototype.connect = function (this: AudioNode, ...a: unknown[]) {
      if (this instanceof AudioBufferSourceNode && this.loop && a[0] instanceof GainNode) { const r = started.get(this) ?? { gain: null }; r.gain = a[0]; started.set(this, r); }
      return connect.apply(this, a);
    } as never;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: unknown[]) {
      if (this.loop) { const r = started.get(this) ?? { gain: null }; started.set(this, r); w.__loops.push(r); }
      return (start as (...b: unknown[]) => void).apply(this, a);
    } as never;
  });
  /* The defect: a looping source never starts. Fails at "the hiss is playing". */
  if (poisoned('tune-hiss')) await page.addInitScript(() => { const start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...a: unknown[]) { if (this.loop) return; return (start as (...b: unknown[]) => void).apply(this, a); } as never; });
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  /* Game sound goes on after the spec's quiet (init scripts run in the order they were added), and the set is given known stations on static. */
  await page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'on' })); } catch { /* not kept */ } });
  const dealt = (await page.evaluate((id) => JSON.parse(localStorage.getItem(`kb-reader:${id}`) ?? 'null') as { deal?: string[] } | null, PLAY.tune))?.deal;
  await page.evaluate(([id, seeded]) => localStorage.setItem(`kb-reader:${id}`, seeded), [PLAY.tune, JSON.stringify({ station: { x: 0.85, y: 0.5 }, dials: { x: 0.02, y: 0.02 }, channels: [{ x: 0.2, y: 0.3 }, { x: 0.45, y: 0.8 }, { x: 0.65, y: 0.2 }], ...(dealt ? { deal: dealt } : {}) })] as const);
  await page.reload();
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  /* The set has shown for a second with no gesture: the hiss was asked for while the mixer was locked. */
  await page.waitForTimeout(1000);
  const started = () => page.evaluate(() => (globalThis as unknown as { __loops: unknown[] }).__loops.length);
  expect(await started(), 'nothing sounds before the first gesture (the mixer is still locked, so the hiss waits)').toBe(0);
  await fine(page).focus();
  await page.keyboard.press('ArrowRight');
  const playing = () => page.evaluate(() => (globalThis as unknown as { __loops: { gain: GainNode | null }[] }).__loops.filter((l) => (l.gain?.gain.value ?? 0) > 0.3).length);
  /* A slow runner decodes the hiss after the unlock; the poll ends as soon as it plays. */
  await expect.poll(playing, { message: 'the hiss is playing', timeout: 5000 }).toBe(1);
});

/**
 * Poison `tune-lock`: the words put back to inert after the reveal.
 */
test('Tune It Out: locking reveals the post', async ({ page }) => {
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  /* The defect: the post is still inert after the reveal (the mark is put back on the words). Fails at "the post is no longer inert". */
  await plant(page, 'tune-lock', () => { const g = document.querySelector('.kb-act-grid:has(.dw-tune)')!; const hold = () => g.querySelector(':scope > .kb-act-main')?.setAttribute('inert', ''); setInterval(hold, 30); }, undefined);
  await lockTheSet(page, set(page), PLAY.tune);
  await expect(set(page), 'the set goes after its reveal').toHaveCount(0, { timeout: 10_000 });
  await expect(cover(page)).toHaveCount(0);
  expect(await grid(page).evaluate((el) => [...el.children].some((k) => k.hasAttribute('inert') && !k.classList.contains('kb-row-layer'))), 'the post is no longer inert').toBe(false);
  await expect(area(page).locator('.kb-bb')).toContainText('Thank you for reading, and good night.');
});

for (const [name, size] of [['desktop', DESK], ['phone', PHONE]] as const) {
  /**
   * Poison `tune-picture`: the picture's canvases left blank, as a plain clone of the row leaves them.
   */
  test(`Tune It Out: the station shows the post as it is, ink and layout, at ${name} width (#2396)`, async ({ page }) => {
    await open(page, { ...TUNE, plays: [INKS[0]!, ...TUNE.plays] }, size);
    await expect(set(page)).toBeVisible();
    await settled(page, { loops: true });
    /* The defect: what is drawn into the picture's canvases is wiped as it is drawn. Fails at "the ink is in the picture". */
    await plant(page, 'tune-picture', () => { const draw = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...a: unknown[]) { if ((this.canvas as Partial<HTMLCanvasElement>).closest?.('[data-dw-pic]')) return; (draw as (...x: unknown[]) => void).apply(this, a); }; }, undefined);
    /* On the station's fine tuning, with the hold off, so the picture is clear and the set stays shut. */
    await turnDialTo(page, holdDial(page), 0);
    await turnDialTo(page, set(page).getByRole('slider', { name: 'Fine tuning' }), (await keptSet(page, PLAY.tune))!.station.x);
    /** The painted share of the row's own ink and of the picture's first copy of it, and where the words' box is in each, from its row's corner. */
    const seen = () => grid(page).evaluate((g) => {
      /* The set and its picture are in the row too, and come first in it: each row is read by its own cells. */
      const read = (row: Element) => {
        const main = row.querySelector(':scope > .kb-act-main')!, ink = main.querySelector<HTMLCanvasElement>('canvas.kb-whoops-ink'), probe = document.createElement('canvas');
        probe.width = 60; probe.height = 60;
        const c = probe.getContext('2d')!;
        if (ink) c.drawImage(ink, 0, 0, 60, 60);
        const d = c.getImageData(0, 0, 60, 60).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i]! > 40) n++;
        const at = row.getBoundingClientRect(), box = main.getBoundingClientRect(), style = getComputedStyle(main.querySelector('.kb-bb')!);
        return { ink: n / 3600, box: [box.left - at.left, box.top - at.top, box.width, box.height].map(Math.round), type: `${style.color} ${style.fontSize} ${style.fontFamily}` };
      };
      return { own: read(g), copy: read(g.querySelector('[data-dw-pic] [data-kb-post-row]')!) };
    });
    await expect.poll(async () => (await seen()).own.ink, { message: 'the post has ink' }).toBeGreaterThan(0.05);
    await expect.poll(async () => { const s = await seen(); return Math.abs(s.own.ink - s.copy.ink); }, { message: 'the ink is in the picture' }).toBeLessThan(0.01);
    const { own, copy } = await seen();
    expect(copy.box, 'the words\' box is where the post has it').toEqual(own.box);
    expect(copy.type, 'in the post\'s own color and type').toBe(own.type);
  });
}

/**
 * Poison `tune-under`: the curtain under the set taken off the page until the set goes, as it was before.
 */
test('Tune It Out: a curtain shut under the set is in its picture, and is what the set fades to (#2396)', async ({ page }) => {
  await open(page, { ...TUNE, plays: [{ card: 'its-curtains', id: PLAY.curtains, config: { fabric: 'red' } }, ...TUNE.plays] });
  await expect(set(page)).toBeVisible();
  await settled(page, { loops: true });
  /* The defect: the row's own next cover is removed as it is drawn. Fails at "the curtain is under the set, inert". */
  await plant(page, 'tune-under', () => { document.querySelectorAll<HTMLElement>('.kb-row-under').forEach((u) => { u.className = 'gone'; u.style.display = 'none'; }); }, undefined);
  const under = grid(page).locator(':scope > .kb-row-under');
  await expect(under.locator('.dw-curtain-button'), 'the curtain is under the set, inert').toHaveCount(1);
  await expect(under).toHaveAttribute('inert', '');
  await expect(set(page).locator('[data-dw-pic] .dw-curtain-button'), 'and in both copies of the picture').toHaveCount(2);
  await under.locator('.dw-curtain-button').evaluate((el) => { (globalThis as { __curtain?: Element }).__curtain = el; });
  await lockTheSet(page, set(page), PLAY.tune);
  await expect(set(page)).toHaveCount(0, { timeout: 10_000 });
  const button = cover(page).locator('.dw-curtain-button');
  await expect(button).toBeVisible();
  expect(await button.evaluate((el) => el === (globalThis as { __curtain?: Element }).__curtain), 'the curtain that was under is the one the reader is given').toBe(true);
  await button.click();
  await expect(cover(page)).toHaveCount(0, { timeout: 5000 });
});

/**
 * A fold over the set, opened: the set comes near the view as the row swings open, so its picture is made while the row is still turned nearly edge on. The site's policy refuses a style written as an attribute
 * (`style-src 'self'`, web/headers.ts), which is how the picture took the row's changes, so it stayed edge on and the station was black but for a line of the curtain (#2424). The rest of this file runs without the
 * policy; this case is about what it does, so it runs under it, as a reader does.
 * Poison `tune-fold`: the picture's two copies of the row left as the swing's first frame had them.
 */
test.describe('Tune It Out under the site\'s policy', () => {
  test.use({ bypassCSP: false });
  test('the station under an opened fold shows the curtain as it hangs under the set (#2424)', async ({ page }) => {
    const refused: string[] = [];
    page.on('console', (m) => { if (/Content Security Policy/u.test(m.text())) refused.push(m.text()); });
    await open(page, { ...TUNE, plays: [{ card: 'its-curtains', id: PLAY.curtains, config: { fabric: 'red' } }, ...TUNE.plays, { card: 'below-the-fold', id: PLAY.fold }] });
    await article(page).locator('.kb-fold-toggle').click();
    await expect(set(page)).toBeVisible();
    await settled(page, { loops: true });
    /* On the station's fine tuning, with the hold off, so the picture is clear and the set stays shut. */
    const kept = (await keptSet(page, PLAY.tune))!;
    await turnDialTo(page, holdDial(page), kept.station.y > 0.5 ? 0 : 1);
    await turnDialTo(page, fine(page), kept.station.x);
    await expect(set(page).locator('[data-dw-pic] .dw-curtain-button'), 'the curtain is in both copies').toHaveCount(2);
    /* The defect: the copies keep the turn the row had as they were made. Fails at "the station's picture is the row under the set". */
    await plant(page, 'tune-fold', () => { document.querySelectorAll<HTMLElement>('[data-dw-shell] > [data-kb-post-row]').forEach((c) => { c.style.transform = 'rotateX(-88deg)'; }); }, undefined);
    /* The roll is held at the picture's top and what the set draws over its picture is taken off, so the picture is looked at alone; then the whole set is, so the row under it is. */
    await set(page).evaluate((el) => {
      const roll = el.querySelector('.dw-tune-roll')!;
      roll.scrollTop = 0;
      Object.defineProperty(roll, 'scrollTop', { get: () => 0, set: () => {} });
      for (const over of el.querySelectorAll<HTMLElement>('.dw-tune-chan-roll, .dw-tune-snow, .dw-tune-vignette, .dw-tune-glass, .dw-tune-bezel, .dw-tune-cap')) over.style.visibility = 'hidden';
      /* All of it in view, clear of the bars at the window's top and foot. */
      el.scrollIntoView({ block: 'center' });
    });
    const clip = await set(page).locator('.dw-tune-screen').evaluate((el) => {
      const r = el.getBoundingClientRect(), hud = document.querySelector('section[aria-label="Game HUD"]')?.getBoundingClientRect().top ?? innerHeight;
      return { x: Math.ceil(r.left), y: Math.ceil(r.top), width: Math.floor(r.width) - 1, height: Math.floor(Math.min(r.bottom, hud - 40) - r.top) - 1 };
    });
    expect(clip.height, 'enough of the screen is in view to compare').toBeGreaterThan(150);
    const shot = async () => PNG.sync.read(await page.screenshot({ clip }));
    const picture = await shot();
    await cover(page).evaluate((el) => { el.style.visibility = 'hidden'; for (const all of el.querySelectorAll<HTMLElement>('*')) all.style.visibility = 'hidden'; });
    const row = await shot();
    /** The share of the pixels that differ by more than a rounding's worth in any channel. */
    const apart = (a: PNG, b: PNG): number => {
      let n = 0;
      for (let i = 0; i < a.data.length; i += 4) if ([0, 1, 2].some((c) => Math.abs(a.data[i + c]! - b.data[i + c]!) > 12)) n++;
      return n / (a.width * a.height);
    };
    const reds = (p: PNG): number => { let n = 0; for (let i = 0; i < p.data.length; i += 4) if (p.data[i]! > 60 && p.data[i]! > 2 * p.data[i + 1]!) n++; return n / (p.width * p.height); };
    expect(reds(row), 'the row under the set is the red curtain').toBeGreaterThan(0.6);
    expect(apart(picture, row), 'the station\'s picture is the row under the set (share of pixels that differ)').toBeLessThan(0.01);
    expect(refused, 'the policy refused nothing').toEqual([]);
  });
});

/**
 * Poison `tune-reload`: the browser's storage cleared before the reload.
 */
test('Tune It Out: a reload shows it tuned', async ({ page }) => {
  await open(page, TUNE);
  await expect(set(page)).toBeVisible();
  await lockTheSet(page, set(page), PLAY.tune);
  await expect(set(page)).toHaveCount(0, { timeout: 10_000 });
  const kept = (await keptSet(page, PLAY.tune))!;
  /* The defect: what the reader kept is lost to the reload. Fails at "the station is the same one". */
  await plant(page, 'tune-reload', () => localStorage.clear(), undefined);
  await page.reload();
  await open(page, TUNE);
  /* The fake's world, and the lock's release with it, starts over; what the browser kept is the station and the dials, so the set comes up on the station and opens on its own, with no dial turned. */
  const second = await keptSet(page, PLAY.tune);
  expect(second?.station, 'the station is the same one').toEqual(kept.station);
  await expect(cover(page), 'with the dials where they were left, the set opens by itself').toHaveCount(0, { timeout: 10_000 });
  await expect(area(page).locator('.kb-bb')).toContainText('Thank you for reading, and good night.');
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ AdFlock */

/* A flock is dealt to cover the words' box: a long post takes a full hand (nine windows), a short one two or three. */
const LONG = [SAID, ...Array.from({ length: 5 }, (_, i) => `Paragraph ${i + 2}. ${WORDS} ${WORDS}`)].join('\n\n');
const ADS: Setup = { plays: [{ card: 'adflock', id: PLAY.ads }], neighbors: 2, words: LONG };
const windows = (page: Page) => article(page).locator('.dw-ad');
/** Waits for the whole hand: a flock is dealt, and its windows arrive one at a time (instances/divided-world/ui/adflock/arrival.ts), the layer marked `data-dw-arriving` until the last has landed. */
async function landed(page: Page, message = 'a flock is dealt'): Promise<void> {
  await expect.poll(() => windows(page).count(), { message }).toBeGreaterThan(2);
  await expect(article(page).locator('.dw-adflock-layer[data-dw-arriving]'), 'every window of the hand has arrived').toHaveCount(0, { timeout: 15_000 });
}
const windowOf = (page: Page, title: string) => article(page).locator('.dw-ad').filter({ has: page.locator('.dw-ad-title', { hasText: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });
const DECOYS = {
  dodge: ['Congratulations!!!', 'Your AI companion'],
  hydra: ['Mod Bot (1 new message)', 'DOWNLOAD MORE RAM', 'Rate your ad experience'],
  nothanks: ['aura.finance', 'Warning', 'Cookies'],
} as const;

/** Opens the post until the load has dealt a window of the decoy's kind: each load is dealt fresh, and a hand holds at most nine of the eleven. */
async function openWith(page: Page, kind: keyof typeof DECOYS): Promise<Locator> {
  for (let load = 0; load < 6; load++) {
    await open(page, ADS);
    await landed(page);
    for (const title of DECOYS[kind]) if ((await windowOf(page, title).count()) > 0) return windowOf(page, title).first();
  }
  throw new Error(`no load dealt a ${kind} window in six tries`);
}

/**
 * The obstacle's controls are small on purpose (a tiny no-thanks line, a window's ×), and "An accessible path costs what the obstacle costs": the path is the keyboard's, the same decoys at the same count of presses. So each close,
 * no-thanks and call-to-action control is a real button, in the tab order, and a Tab then Enter reaches and presses it with no pointer at all.
 * Poison `ads-keys`: the no-thanks lines taken out of the tab order.
 */
test('AdFlock: every close, no-thanks and call-to-action control is a button a Tab reaches and Enter presses', async ({ page }) => {
  await open(page, ADS);
  await landed(page);
  /* The defect: the no-thanks lines are out of the tab order. Fails at "each is a real button in the tab order". */
  await plant(page, 'ads-keys', () => document.querySelectorAll('.dw-ad-nt').forEach((b) => b.setAttribute('tabindex', '-1')), undefined);
  const controls = await page.evaluate(() => [...document.querySelectorAll('.dw-adflock-layer :is(.dw-ad-x, .dw-ad-nt, .dw-ad-cta)')].map((el) => ({ tag: el.tagName, tab: (el as HTMLElement).tabIndex })));
  expect(controls.filter((c) => c.tag !== 'BUTTON' || c.tab < 0), 'each is a real button in the tab order').toEqual([]);
  expect(controls.length, 'a close and a call to action to every window, and a no-thanks line to some').toBeGreaterThanOrEqual((await windows(page).count()) * 2);
  /* Tab through the page: every control is reached, and each reached one is the one that holds focus (so Enter presses it). */
  await page.locator('body').click({ position: { x: 1, y: 1 } });
  const want = await windows(page).locator(':is(.dw-ad-x, .dw-ad-nt, .dw-ad-cta)').count();
  const reached = new Set<string>();
  for (let i = 0; i < 200 && reached.size < want; i++) {
    await page.keyboard.press('Tab');
    const at = await page.evaluate(() => { const a = document.activeElement; return a?.matches('.dw-adflock-layer :is(.dw-ad-x, .dw-ad-nt, .dw-ad-cta)') ? `${a.closest('[role=dialog]')?.getAttribute('aria-labelledby')}:${a.className}` : null; });
    if (at) reached.add(at);
  }
  expect(reached.size, 'a Tab reached every close, no-thanks and call-to-action control').toBe(want);
  /* Enter on a no-thanks line closes its window: a load that dealt one is waited for, so this always runs. */
  const nt = await openWith(page, 'nothanks');
  const handle = await nt.elementHandle();
  await nt.locator('.dw-ad-nt').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => handle!.evaluate((e) => e.isConnected), { message: 'Enter on the no-thanks line closes its window' }).toBe(false);
});

/**
 * Poison `ads-cover`: the layer reaches over the post above.
 */
test('AdFlock: the windows cover the row and not the posts around it', async ({ page }) => {
  await open(page, ADS);
  await landed(page);
  const layer = article(page).locator('.dw-adflock-layer');
  /* The defect: the layer reaches 120 px over the post above it, so its windows can hang over that post. Fails at "at most the overhang above". */
  await plant(page, 'ads-cover', () => { const el = document.querySelector<HTMLElement>('.dw-adflock-layer')!; el.style.top = '-120px'; el.style.height = `${el.offsetHeight + 120}px`; }, undefined);
  expect(await layer.evaluate((el) => getComputedStyle(el).overflow), 'the layer clips its windows').toBe('hidden');
  const g = await borderBox(grid(page));
  const l = await borderBox(layer);
  expect(l.left, 'the layer is no wider than the row').toBeGreaterThanOrEqual(g.left - 15);
  expect(l.top, 'at most the overhang above').toBeGreaterThanOrEqual(g.top - 15);
  expect(l.bottom, 'and below').toBeLessThanOrEqual(g.bottom + 15);
  /* No other post is under the layer: each neighbor's box and the layer share no more than a pixel. */
  const neighbors = await page.evaluate(() => { const me = document.querySelector('.dw-adflock-layer')!.closest('article')!; return [...me.parentElement!.children].filter((k) => k !== me && k.tagName === 'ARTICLE').map((k) => { const r = k.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; }); });
  expect(neighbors.length, 'the post has neighbors').toBeGreaterThanOrEqual(2);
  for (const n of neighbors) {
    const overlap = Math.min(l.right, n.right) - Math.max(l.left, n.left) > 0 ? Math.min(l.bottom, n.bottom) - Math.max(l.top, n.top) : 0;
    expect(overlap, 'the flock\'s layer reaches no other post (px of overlap)').toBeLessThanOrEqual(1);
  }
  /* The words are covered: a grid of points over the words' box, most of them under some window. */
  const covered = await page.evaluate(() => {
    const words = document.querySelector('.dw-adflock-layer')!.closest('article')!.querySelector('.kb-bb')!.getBoundingClientRect();
    const wins = [...document.querySelectorAll('.dw-adflock-layer .dw-ad')].map((w) => w.getBoundingClientRect());
    let hit = 0, all = 0;
    for (let i = 0; i < 12; i++) for (let j = 0; j < 6; j++) {
      const x = words.left + ((i + 0.5) / 12) * words.width, y = words.top + ((j + 0.5) / 6) * words.height;
      all++;
      if (wins.some((r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom)) hit++;
    }
    return hit / all;
  });
  expect(covered, 'the share of the words\' box under a window (windows overlap, and each is jittered in its cell)').toBeGreaterThan(0.35);
});

/**
 * Poison `ads-drag`: a drag that does not move the window.
 */
test('AdFlock: a drag moves a window by its title bar, and so does an arrow key', async ({ page }) => {
  await open(page, ADS);
  await landed(page);
  /* The defect: the pointer's moves never reach a title bar. Fails at "it moved with the pointer across". */
  await plant(page, 'ads-drag', () => document.addEventListener('pointermove', (e) => { if ((e.target as Element).closest('.dw-ad-tb')) e.stopImmediatePropagation(); }, true), undefined);
  const top = windows(page).last();
  const bar = top.locator('.dw-ad-tb');
  await top.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const layer = await borderBox(article(page).locator('.dw-adflock-layer'));
  const w0 = await borderBox(top);
  const dx = w0.right + 30 <= layer.right ? 30 : -30;
  const dy = w0.bottom + 20 <= layer.bottom ? 20 : -20;
  const b = await borderBox(bar);
  const from = { x: b.left + 12, y: (b.top + b.bottom) / 2 };
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('.dw-ad-tb') !== null, [from.x, from.y] as const), 'the title bar is what is under the pointer').toBe(true);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 });
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 4 });
  await page.mouse.up();
  const w1 = await borderBox(top);
  expect(w1.left - w0.left, 'it moved with the pointer across').toBeCloseTo(dx, 0);
  expect(w1.top - w0.top, 'and down').toBeCloseTo(dy, 0);
  await bar.focus();
  /* Towards the room the layer has: a window at its edge is held there, and a move that is held is not a move that failed. */
  const way = w1.right + 40 <= layer.right ? 'ArrowRight' : 'ArrowLeft';
  await page.keyboard.press(way);
  await page.keyboard.press(way);
  const w2 = await borderBox(top);
  expect(Math.abs(w2.left - w1.left), 'an arrow key moves a focused title bar 20 px, twice here').toBeGreaterThanOrEqual(20);
});

/**
 * Poison `ads-hint`: a hint that never shows. The owner's arrow-key hint: a few words on a title bar while it has keyboard focus, in the window's own look, and not while a pointer has pressed it.
 */
test('AdFlock: a title bar focused from the keyboard shows that the arrow keys move its window, and one pressed by a pointer does not', async ({ page }) => {
  await open(page, ADS);
  await landed(page);
  /* The defect: the hint is never drawn. Fails at "keyboard focus shows the hint". */
  await plant(page, 'ads-hint', () => { const s = document.createElement('style'); s.textContent = '.dw-ad-hint { display: none !important; }'; document.head.append(s); }, undefined);
  const top = windows(page).last();
  const bar = top.locator('.dw-ad-tb');
  const hint = bar.locator('.dw-ad-hint');
  await top.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  /* A pointer's press focuses the bar without showing the ring or the hint. */
  const b = await borderBox(bar);
  await page.mouse.click(b.left + 8, (b.top + b.bottom) / 2);
  expect(await bar.evaluate((el) => el === document.activeElement), 'the press focused the bar').toBe(true);
  await expect(hint, 'a pointer\'s focus shows no hint').toBeHidden();
  /* From the keyboard: a key pressed, then focus moved to the bar, is focus-visible. */
  await page.mouse.click(5, 5);
  await page.keyboard.press('Shift');
  await bar.focus();
  await expect(hint, 'keyboard focus shows the hint').toBeVisible();
  await expect(hint).toHaveText('Arrow keys move');
  /* Inside the bar, on one line, and readable on every look's own colors. */
  const h = await borderBox(hint), b2 = await borderBox(bar);
  expect(h.left >= b2.left && h.right <= b2.right && h.top >= b2.top && h.bottom <= b2.bottom, 'the hint stands inside the title bar').toBe(true);
  const looks = await page.evaluate(() => {
    const lum = (c: string): number => { const [r, g, bl] = (c.match(/[\d.]+/gu) ?? []).slice(0, 3).map(Number).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!; };
    return ['classic', 'loud', 'chat', 'keygen', 'slick'].map((look) => {
      const w = document.createElement('div'); w.className = `dw-ad dw-ad-${look}`;
      const tb = document.createElement('div'); tb.className = 'dw-ad-tb';
      const s = document.createElement('span'); s.className = 'dw-ad-hint'; s.style.display = 'inline-block'; s.textContent = 'Arrow keys move';
      tb.append(s); w.append(tb); document.querySelector('.dw-adflock-layer')!.append(w);
      const cs = getComputedStyle(s);
      const [a, z] = [lum(cs.color), lum(cs.backgroundColor)];
      const out = { look, color: cs.color, background: cs.backgroundColor, ratio: (Math.max(a, z) + 0.05) / (Math.min(a, z) + 0.05), opaque: !/rgba\(.*, 0\)$|transparent/u.test(cs.backgroundColor) };
      w.remove();
      return out;
    });
  });
  /* Each look draws the hint in its own palette: no two looks' chips are the same, so a look that lost its rule (and fell back to classic's) is seen. */
  expect(new Set(looks.map((l) => `${l.color}/${l.background}`)).size, 'each look\'s hint has colors of its own').toBe(looks.length);
  for (const l of looks) {
    expect(l.opaque, `${l.look}: the hint has a background of its own`).toBe(true);
    expect(l.ratio, `${l.look}: the hint's words against its background`).toBeGreaterThanOrEqual(4.5);
  }
});

/**
 * Poison `ads-dodge`: a × that really closes at the first press. `ads-hydra`, `ads-cta` and `ads-nothanks` are on the cases below.
 */
test('AdFlock: a dodging × leaps twice and closes on the third press', async ({ page }) => {
  const win = await openWith(page, 'dodge');
  const handle = await win.elementHandle();
  /* The defect: the dodging × really closes its window at the first press. Fails at "the window leaps at press 1". */
  await plant(page, 'ads-dodge', (title: string) => document.addEventListener('click', (e) => { const x = (e.target as Element).closest('.dw-ad-x'); const win = x?.closest('.dw-ad'); if (x && win?.querySelector('.dw-ad-title')?.textContent === title) { e.stopImmediatePropagation(); win.remove(); } }, true), await win.locator('.dw-ad-title').innerText());
  const x = win.getByRole('button', { name: /^Close / });
  const total = await windows(page).count();
  const places: string[] = [];
  for (let press = 1; press <= 2; press++) {
    const was = JSON.stringify(await borderBox(win));
    await x.focus();
    await page.keyboard.press('Enter');
    await expect.poll(async () => JSON.stringify(await borderBox(win)), { message: `the window leaps at press ${press}`, timeout: 4000 }).not.toBe(was);
    places.push(was);
    expect(await handle!.evaluate((e) => e.isConnected), `the window is still there after press ${press}`).toBe(true);
    expect(await windows(page).count(), 'and no other came').toBe(total);
  }
  await x.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => handle!.evaluate((e) => e.isConnected), { message: 'the third press closes it' }).toBe(false);
  expect(await windows(page).count()).toBe(total - 1);
});

test('AdFlock: a hydra\'s × closes its window and another pops up', async ({ page }) => {
  const win = await openWith(page, 'hydra');
  const handle = await win.elementHandle();
  const total = await windows(page).count();
  /* The defect: the hydra's × closes without another popping up. Fails at "another popped up in its place". */
  await plant(page, 'ads-hydra', (title: string) => document.addEventListener('click', (e) => { const x = (e.target as Element).closest('.dw-ad-x'); const win = x?.closest('.dw-ad'); if (x && win?.querySelector('.dw-ad-title')?.textContent === title) { e.stopImmediatePropagation(); win.remove(); } }, true), await win.locator('.dw-ad-title').innerText());
  await win.getByRole('button', { name: /^Close / }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => handle!.evaluate((e) => e.isConnected), { message: 'it closes' }).toBe(false);
  expect(await windows(page).count(), 'another popped up in its place').toBe(total);
});

/**
 * An ad's call to action pops up another ad and spends none of the load's spawns (the three a hydra's × has): press it past the three, five times, and each press opens one more window, and then a hydra's × still opens one in its place.
 * Poison `ads-cta`: a call to action that opens nothing.
 */
test('AdFlock: every call to action pops up another ad, however many, and a hydra\'s × still opens one after them', async ({ page }) => {
  const win = await openWith(page, 'hydra');
  const handle = await win.elementHandle();
  const total = await windows(page).count();
  /* The defect: a call to action opens nothing. Fails at "call to action 1 pops up another ad". */
  await plant(page, 'ads-cta', () => document.addEventListener('click', (e) => { if ((e.target as Element).closest('.dw-ad-cta')) e.stopImmediatePropagation(); }, true), undefined);
  for (let spawn = 1; spawn <= 5; spawn++) {
    await windows(page).first().locator('.dw-ad-cta').focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => windows(page).count(), { message: `call to action ${spawn} pops up another ad` }).toBe(total + spawn);
  }
  await win.getByRole('button', { name: /^Close / }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => handle!.evaluate((e) => e.isConnected), { message: 'the hydra closes' }).toBe(false);
  expect(await windows(page).count(), 'and another popped up in its place: no call to action spent a spawn').toBe(total + 5);
});

/**
 * A hydra's × opens another ad only while the load's three spawns last, and then only closes. A flock is grown with calls to action (which spend none) until four hydras are up, so the fourth × is pressed for certain.
 * Poison `ads-hydra-budget`: a hydra's × that opens another ad however many have been spent.
 */
test('AdFlock: a hydra\'s × opens another ad three times, and the fourth only closes', async ({ page }) => {
  test.setTimeout(120_000);
  const hydras = (): Locator => windows(page).filter({ has: page.locator('.dw-ad-title', { hasText: new RegExp(`^(${DECOYS.hydra.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})$`) }) });
  let grown = false;
  for (let load = 0; load < 8 && !grown; load++) { /* each load its own seed, since a load's hand and spawns are the seed's */
    await open(page, ADS, DESK, `hydras-${load}`);
    await landed(page);
    for (let press = 0; press < 6 && (await hydras().count()) < 4; press++) {
      const was = await windows(page).count();
      await windows(page).first().locator('.dw-ad-cta').focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => windows(page).count()).toBe(was + 1);
    }
    grown = (await hydras().count()) >= 4;
  }
  expect(grown, 'a seed grew four hydras in eight tries').toBe(true);
  /* The defect: a hydra's × opens another ad past the spawns too (from the fourth press on, a press on another window's call to action follows it). Fails at "the fourth × only closes". */
  await plant(page, 'ads-hydra-budget', () => { let presses = 0; document.addEventListener('click', (e) => { if ((e.target as Element).closest('.dw-ad-x') && ++presses > 3) setTimeout(() => (document.querySelector('.dw-ad-cta') as HTMLElement | null)?.click(), 0); }, true); }, undefined);
  for (let press = 1; press <= 4; press++) {
    const was = await windows(page).count();
    const x = hydras().first().getByRole('button', { name: /^Close / });
    await x.focus();
    await page.keyboard.press('Enter');
    if (press <= 3) await expect.poll(() => windows(page).count(), { message: `hydra × ${press} opens another ad in its place`, timeout: 4000 }).toBe(was);
    else { await frames(page, 6); expect(await windows(page).count(), 'the fourth × only closes').toBe(was - 1); }
  }
});

test('AdFlock: a no-thanks ad\'s × is dead and its tiny line of words closes it', async ({ page }) => {
  const win = await openWith(page, 'nothanks');
  const handle = await win.elementHandle();
  const total = await windows(page).count();
  /* The defect: the no-thanks ad's × really closes. Fails at "the × does nothing". */
  await plant(page, 'ads-nothanks', (title: string) => document.addEventListener('click', (e) => { const x = (e.target as Element).closest('.dw-ad-x'); const win = x?.closest('.dw-ad'); if (x && win?.querySelector('.dw-ad-title')?.textContent === title) { e.stopImmediatePropagation(); win.remove(); } }, true), await win.locator('.dw-ad-title').innerText());
  await win.getByRole('button', { name: /^Close / }).focus();
  await page.keyboard.press('Enter');
  await frames(page, 4);
  expect(await handle!.evaluate((e) => e.isConnected), 'the × does nothing').toBe(true);
  expect(await windows(page).count()).toBe(total);
  await win.locator('.dw-ad-nt').focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => handle!.evaluate((e) => e.isConnected), { message: 'the line of words closes it' }).toBe(false);
  expect(await windows(page).count()).toBe(total - 1);
});

/**
 * The page's chance is one seeded source per load (`?seed=`, design section 2; every draw reads `useKayfa().chance`, which Math.random no longer reaches): a load given another seed deals another hand, and
 * nothing keeps the flock from one load to the next. The two loads are named different seeds through the address; this case is the same on every run.
 * Poison `ads-reload`: the same seed on both loads, which deals the same hand twice (and so reads as a flock kept across loads).
 */
test('AdFlock: a reload deals again', async ({ page }) => {
  const [firstSeed, secondSeed] = poisoned('ads-reload') ? ['ads-reload-a', 'ads-reload-a'] : ['ads-reload-a', 'ads-reload-b'];
  const signature = async () => {
    await landed(page);
    return page.evaluate(() => [...document.querySelectorAll('.dw-adflock-layer .dw-ad')].map((w) => `${w.querySelector('.dw-ad-title')!.textContent}@${Math.round((w as HTMLElement).offsetLeft)},${Math.round((w as HTMLElement).offsetTop)}`).join('|'));
  };
  await open(page, ADS, DESK, firstSeed);
  const first = await signature();
  await page.reload();
  await open(page, ADS, DESK, secondSeed);
  const second = await signature();
  expect(second, 'a fresh hand, placed afresh').not.toBe(first);
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Present For You */

/** The wrapping the cases play the box in: neither the default (Cherry and Gold), and a ribbon that stands apart from its paper. */
const WRAPPED = { paper: 'forest', ribbon: 'red' } as const;

/**
 * Which paper and ribbon a box is drawn in, read from the pixels of the sprite on the page (the tinted sheet is an object URL, so its color is in the picture and in no attribute). Each opaque pixel
 * is taken in linear light and divided by its brightest channel, which leaves the tint's direction whatever the shading; the paper is the median direction of the whole box (it covers most of it) and
 * the ribbon the median of the pixels whose direction is far from the paper's. Each is the palette entry whose own direction is nearest.
 * It tells a paper from a ribbon apart by hue, so it cannot read a dark wrapping (Midnight paper, Black ribbon: their pixels fall under the cutoff) or a ribbon the same color as its paper (White on
 * Snow, Black on Midnight); the e2e only uses wrappings it can read.
 */
async function wrappingDrawn(page: Page, scope: Locator): Promise<{ readonly paper: string; readonly ribbon: string }> {
  const sprite = scope.locator('.dw-present-sprite').first();
  await expect.poll(() => sprite.evaluate((el) => (el as HTMLElement).style.backgroundImage.startsWith('url(')), { message: 'the box is drawn from its tinted sheet', timeout: 10_000 }).toBe(true);
  const palette = (list: readonly Wrap[]) => list.map((w) => ({ key: w.key, hex: w.hex }));
  return sprite.evaluate(async (el, { papers, ribbons }) => {
    const url = /url\("?([^"]+)"?\)/u.exec((el as HTMLElement).style.backgroundImage)![1]!;
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0);
    const data = g.getImageData(0, 0, canvas.width, canvas.height).data;
    const lin = (b: number) => { const c = b / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const dir = (r: number, gr: number, b: number): [number, number, number] => { const m = Math.max(r, gr, b); return [r / m, gr / m, b / m]; };
    const dist = (a: number[], b: number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    const median = (v: number[]) => v.sort((x, y) => x - y)[v.length >> 1]!;
    const dirs: [number, number, number][] = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! < 230) continue;
      const r = lin(data[i]!), gr = lin(data[i + 1]!), b = lin(data[i + 2]!);
      if (Math.max(r, gr, b) < 0.04) continue;
      dirs.push(dir(r, gr, b));
    }
    const mid = (list: number[][]): number[] => [0, 1, 2].map((c) => median(list.map((d) => d[c]!)));
    const hexDir = (hex: string) => { const n = parseInt(hex.slice(1), 16); return dir(lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255)); };
    const nearest = (list: { key: string; hex: string }[], to: number[]) => list.reduce((best, w) => (dist(hexDir(w.hex), to) < dist(hexDir(best.hex), to) ? w : best)).key;
    const paper = mid(dirs);
    const apart = dirs.filter((d) => dist(d, paper) > 0.35);
    return { paper: nearest(papers, paper), ribbon: apart.length > 40 ? nearest(ribbons, mid(apart)) : 'none' };
  }, { papers: palette(PAPERS), ribbons: palette(RIBBONS) });
}

/** The author's press on a box: the box, then the question's Open it (nothing is sent before it). */
async function openIt(page: Page, box: Locator) {
  await box.getByRole('button', { name: BOX_NAME }).click();
  const ask = page.getByRole('dialog', { name: ASK.title });
  await expect(ask, 'the author is asked first').toBeVisible();
  await ask.getByRole('button', { name: ASK.yes }).click();
}

const WHOOPS_GIFT = { card: 'whoops', config: { color: '#19e3ff', seed: 2591 } } as const;

/**
 * Wraps a gift in a present on the post, as the giver: the demo's player, whose Hooligan plays it on Spritey's post (the demo's other player's), then signs the page in as `who` and opens the thread again.
 * The giver plays through the fake's own `playCard`, as the app's play form does (its gift argument), holding the box and the gift in the hand.
 */
async function wrapAndOpenAs(page: Page, who: 'giver' | 'author' | 'stranger', config: Readonly<Record<string, unknown>> = WRAPPED) {
  await page.setViewportSize(DESK);
  quiet(page);
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const { thread, wrapped } = await page.evaluate(async ({ gift, words, config }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { me, characters } = w.__kbDemo;
    const made = fake.seed.thread('general', characters.spritey, 'Season Two', 'The thread the present is on.');
    const post = fake.seed.post(made.thread, characters.spritey, words);
    fake.seed.wallet(me, 900);
    fake.seed.cards(me, { 'present-for-you': 1, [gift.card]: 1 });
    const answer = await fake.playCard('present-for-you', characters.hooligan, post, config, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: gift.card, config: gift.config, how: 'spring' });
    return { thread: made.thread, wrapped: answer.ok ? 'ok' : answer.error };
  }, { gift: WHOOPS_GIFT, words: SAID, config });
  expect(wrapped, 'the giver wrapped the gift').toBe('ok');
  await showAs(page, thread, who);
  return thread;
}

/** Signs the page in as a player and shows the thread again from the board, so the thread reads as that player. */
async function showAs(page: Page, thread: string, who: 'giver' | 'author' | 'stranger') {
  await page.evaluate(({ role }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { me, other } = w.__kbDemo;
    fake.signInAs(role === 'giver' ? me : role === 'author' ? other : fake.seed.account('stranger', { seasoned: true }));
  }, { role: who });
  await page.evaluate((t) => { history.pushState(null, '', '/b/general'); window.dispatchEvent(new PopStateEvent('popstate')); history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
}

/**
 * Poison `present-box`: a question offered to a reader who did not write the post (an Open it button on the page after the press). Poison `present-box-wrap`: the box drawn in the default wrapping (Cherry and Gold) whatever it was played with.
 * A reader who is not the author sees the box as a button named "A present", presses it, and is told whose it is; nothing is asked and nothing is sent.
 */
test('Present For You: the giver plays it with a gift, and the giver and another reader see the box, press it, and are told only its author can open it', async ({ page }) => {
  for (const who of ['giver', 'stranger'] as const) {
    await wrapAndOpenAs(page, who);
    const box = article(page).locator('.dw-present-face');
    await expect(box, `${who} sees the box`).toBeVisible();
    await page.evaluate(() => { const w = globalThis as unknown as E2eWindow & { __opens?: number }; const fake = w.__kbFake; const real = fake.openGift.bind(fake); w.__opens = 0; fake.openGift = ((id: string) => { w.__opens! += 1; return real(id); }) as typeof fake.openGift; });
    /* The defect: the press offers a reader who did not write the post the question. Fails at "is asked nothing". */
    await plant(page, 'present-box', () => { const b = document.createElement('button'); b.textContent = 'Open it'; document.body.append(b); }, undefined);
    /* The defect: the box is drawn in the default wrapping, Cherry and Gold. Fails at "the box is drawn in the wrapping it was played with". */
    await plant(page, 'present-box-wrap', () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const g = canvas.getContext('2d')!;
      g.fillStyle = '#c8202a'; g.fillRect(0, 0, 8, 8);
      g.fillStyle = '#ffd23f'; g.fillRect(3, 0, 2, 8);
      document.querySelectorAll<HTMLElement>('.dw-present-sprite').forEach((s) => { s.style.backgroundImage = `url(${canvas.toDataURL()})`; });
    }, undefined);
    await expect(box.getByRole('button', { name: BOX_NAME }), `${who}'s box is the button`).toBeVisible();
    expect(await box.innerText(), 'the box says nothing of its own and not what is inside').toBe('');
    expect(await wrappingDrawn(page, box), 'the box is drawn in the wrapping it was played with').toEqual(WRAPPED);
    await box.getByRole('button', { name: BOX_NAME }).click();
    await expect(page.getByRole('tooltip'), `${who} is told whose it is`).toContainText(onlyWords('Spritey'));
    await expect(page.getByRole('button', { name: ASK.yes }), `${who} is asked nothing`).toHaveCount(0);
    expect(await page.evaluate(() => (globalThis as unknown as { __opens: number }).__opens), `${who}'s press sends nothing`).toBe(0);
  }
});

/**
 * The author presses the box and then Open it, and the answer is held: the box shakes for exactly as long as the request is out (its sheet is the shake's, six frames wide, and the frame moves), the button is off, and when the answer is let go the shake ends and the gift draws.
 * Poison `present-open`: an open that answers "landed" and lands nothing (no gift is drawn), Poison `present-shake`: a box that never shows its shake (its sheet held at one frame).
 */
test('Present For You: the author opens it, the box shakes while the answer is out, and the gift draws', async ({ page }) => {
  await wrapAndOpenAs(page, 'author');
  const box = article(page).locator('.dw-present-face');
  await expect(box.getByRole('button', { name: BOX_NAME })).toBeVisible();
  expect(await article(page).locator('canvas.kb-whoops-ink, .kb-whoops').count(), 'no ink is on the post before the open').toBe(0);
  const sprite = box.locator('.dw-present-sprite');
  /* How many frames wide the sprite's sheet is drawn, and which frame is shown: the rest sheet is one frame, the shake's six. Box.tsx sets background-size to frames x 100% and background-position
   * to frame/(frames-1) x 100%, so both are read from their percentages and neither depends on the sprite's size. */
  const sheet = () => sprite.evaluate((el) => {
    const style = getComputedStyle(el);
    const frames = Math.round(parseFloat(style.backgroundSize) / 100);
    return { frames, at: frames > 1 ? Math.round((parseFloat(style.backgroundPositionX) / 100) * (frames - 1)) : 0 };
  });
  await expect.poll(async () => (await sheet()).frames, { message: 'at rest, the box is one frame', timeout: 10_000 }).toBe(1);
  /* The defect: the open's request is out but the box does not shake (a style holds its sheet at one frame). Fails at "the box shakes while the request is out". */
  await plant(page, 'present-shake', () => { const st = document.createElement('style'); st.textContent = '.dw-present-sprite { background-size: 100% 100% !important; }'; document.head.append(st); }, undefined);
  /* The defect: the open answers that the gift landed, and none was. Fails at "the gift draws as itself". */
  await plant(page, 'present-open', () => { const fake = (globalThis as unknown as E2eWindow).__kbFake; fake.openGift = async (id: string) => ({ ok: true as const, value: { box: id, did: 'landed' as const, gift: null, why: null, inside: null } }); }, undefined);
  /* The request is held: it answers only when the case lets it go. */
  await page.evaluate(() => {
    const w = globalThis as unknown as E2eWindow & { __release?: () => void };
    const fake = w.__kbFake;
    const real = fake.openGift.bind(fake);
    fake.openGift = (id: string) => new Promise((resolve) => { w.__release = () => resolve(real(id)); }) as ReturnType<typeof fake.openGift>;
  });
  await box.getByRole('button', { name: BOX_NAME }).click();
  await expect(page.getByRole('dialog', { name: ASK.title }), 'the author is asked first').toBeVisible();
  expect(await page.evaluate(() => (globalThis as unknown as { __release?: () => void }).__release), 'nothing is sent before Open it').toBeUndefined();
  await page.getByRole('dialog', { name: ASK.title }).getByRole('button', { name: ASK.yes }).click();
  await expect(box.getByRole('button', { name: BOX_NAME }), 'the box is off while the request is out').toHaveAttribute('aria-disabled', 'true');
  await expect.poll(async () => (await sheet()).frames, { message: 'the box shakes while the request is out', timeout: 5000 }).toBe(6);
  const at = new Set<number>();
  /* Read every 30ms, under one frame's 41.7ms: the shake loops its six frames in 250ms (24fps), and the poll's default steps (100, 250, 500, then 1000ms) fall on the loop's own beat, so
     past the first two reads each lands on the frame the one before it saw and the set holds at two. */
  await expect.poll(async () => { at.add((await sheet()).at); return at.size; }, { message: 'the shake moves frame to frame', timeout: 5000, intervals: [30] }).toBeGreaterThan(2);
  await page.waitForTimeout(1000);
  expect((await sheet()).frames, 'the shake goes on for as long as the request is out').toBe(6);
  await page.evaluate(() => (globalThis as unknown as { __release: () => void }).__release());
  await expect(box, 'the box goes after its unwrap').toHaveCount(0, { timeout: 6000 });
  await expect.poll(() => article(page).locator('canvas.kb-whoops-ink, .kb-whoops').count(), { message: 'the gift draws as itself: Whoops! ink is on the post', timeout: 10_000 }).toBeGreaterThan(0);
});

/**
 * The giver picks the paper and the ribbon in the play form (Grape and Sky, neither the form's draw nor the default), wraps a piece of gear, and the box on the post is drawn in them.
 * Poison `present-wrap`: the form's choice never reaches the played box (the box is played in the default wrapping); fails at "the played box is drawn in Grape and Sky".
 */
test('Present For You: the wrapping picked in the form is the wrapping of the played box', async ({ page }) => {
  await page.addInitScript(() => {
    let demo: unknown;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set(v: { me: string }) {
        demo = v;
        const fake = (globalThis as E2eWindow).__kbFake;
        fake.seed.cards(v.me, { 'present-for-you': 1 });
        fake.seed.gear(v.me, { 'baseball-cap': 1 });
        fake.seed.wallet(v.me, 900);
        void fake.closeCue('present-for-you');
      },
    });
  });
  await page.setViewportSize(DESK);
  quiet(page);
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  await page.evaluate(() => { const t = (globalThis as E2eWindow).__kbDemo.thread; history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.locator('article').first()).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
  await armCard(page, /^Present For You\b/);
  await page.getByRole('button', { name: /^Play Present For You on post \d+$/u }).last().click();
  const dialog = page.getByRole('dialog', { name: 'Present For You' });
  await expect(dialog).toBeVisible();
  /* The radios are visually hidden, so each is chosen by its label, as a pointer does. */
  const radio = (name: string) => page.getByRole('radio', { name, exact: true });
  await dialog.locator('label.dw-present-tile', { has: radio('Baseball Cap') }).click();
  await dialog.locator('label.dw-present-swatch', { has: radio('Grape') }).click();
  await dialog.locator('label.dw-present-swatch', { has: radio('Sky') }).click();
  await expect(radio('Grape'), 'Grape is picked').toBeChecked();
  await expect(radio('Sky'), 'Sky is picked').toBeChecked();
  /* The defect: the box goes out in the default wrapping whatever was picked (the page's play is changed to send none). */
  await plant(page, 'present-wrap', () => { const fake = (globalThis as unknown as E2eWindow).__kbFake; const real = fake.playCard.bind(fake); fake.playCard = ((card: string, who: string, target: string, config: unknown, ...rest: unknown[]) => (real as (...a: unknown[]) => unknown)(card, who, target, {}, ...rest)) as typeof fake.playCard; }, undefined);
  await dialog.getByRole('button', { name: /^Play\b/ }).click();
  /* A play that arrives is thrown at its post once the post's content area has been framed, and drawn only after (docs/plans/2026-12-16-play-landing-plan.md, Tasks 4 and 5), so the post played on, the last, is brought to the middle of the window. */
  await page.locator('article').last().locator('[data-kb-content-area]').first().evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = page.locator('.dw-present-face').first();
  await expect(box, 'the box is on the post').toBeVisible({ timeout: 10_000 });
  expect(await wrappingDrawn(page, box), 'the played box is drawn in Grape and Sky').toEqual({ paper: 'grape', ribbon: 'sky' });
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Present For You, what it holds */

/**
 * Gear in the Giftbox (docs/plans/2026-11-28-gear-in-the-giftbox-plan.md, Task 6): a box holds a Move to spring, a card to give or a piece of gear, and each way it ends is read on the thread: the author's reveal, the Lens's row and what another reader sees.
 * `KB_SHOTS=<dir>` also saves each case's screens there at twice the pixels (a reader's look at them, never part of a run).
 */
const SHOTS = process.env.KB_SHOTS ?? '';
test.describe('Present For You, what it holds', () => {
  test.use({ deviceScaleFactor: SHOTS === '' ? 1 : 2 });

  type Held = 'gear' | 'card' | 'spring' | 'returned';
  const GEAR = 'baseball-cap';
  const shot = async (page: Page, name: string, of?: Locator) => { if (SHOTS !== '') await (of ?? page).screenshot({ path: `${SHOTS}/${name}.png` }); };

  /**
   * Wraps what `held` says as the demo's player on Spritey's post, then signs the page in as `who`. `returned` is a Move that cannot land when the box is opened: the post holds three Whoops! already.
   * The wrap goes through the fake's own `playCard`, as the play form's does; `gift` is the argument the form sends.
   */
  async function wrapHeld(page: Page, who: 'author' | 'stranger', held: Held) {
    await page.setViewportSize(DESK);
    quiet(page);
    await page.goto('/b/general');
    await page.waitForFunction(() => '__kbFake' in globalThis);
    const { thread, box, wrapped } = await page.evaluate(async ({ held, words, gear, card }) => {
      const w = globalThis as E2eWindow;
      const fake = w.__kbFake;
      const { me, characters } = w.__kbDemo;
      const made = fake.seed.thread('general', characters.spritey, 'Season Two', 'The thread the present is on.');
      const post = fake.seed.post(made.thread, characters.spritey, words);
      fake.seed.wallet(me, 900);
      fake.seed.cards(me, { 'present-for-you': 1, whoops: 1 });
      fake.seed.gear(me, { [gear]: 1 });
      if (held === 'returned') {
        const filler = fake.seed.character(fake.seed.account('filler', { seasoned: true }), 'Filler', 'face');
        [1, 2, 3].forEach((layer) => fake.seed.card(filler, post, 'whoops', { layer, live: true, config: card.config, message: 'Filler', id: `00000000-0000-4000-8000-0000000b0${layer}0` }));
      }
      const gift = held === 'gear' ? { kind: 'gear' as const, gear } : { kind: 'card' as const, card: card.card, config: card.config, how: held === 'card' ? 'give' as const : 'spring' as const };
      const answer = await fake.playCard('present-for-you', characters.hooligan, post, {}, '', 'post', undefined, undefined, undefined, undefined, gift);
      return { thread: made.thread, box: answer.ok ? answer.value.id : '', wrapped: answer.ok ? 'ok' : answer.error };
    }, { held, words: SAID, gear: GEAR, card: WHOOPS_GIFT });
    expect(wrapped, 'the giver wrapped the gift').toBe('ok');
    await showAs(page, thread, who);
    return { thread, box };
  }

  /**
   * The page hears the box opened on its channel, with no read again (no rejoin): the post's mark says so.
   */
  const presentMark = (page: Page) => article(page).locator('.kb-mark[data-kb-card="present-for-you"]');
  const heardOpen = async (page: Page) => {
    await expect(presentMark(page), 'the page learned the box was opened').toHaveAttribute('aria-label', /Opened/, { timeout: 10_000 });
  };

  const lensRow = async (page: Page) => {
    await presentMark(page).click();
    const lens = page.getByRole('dialog');
    await expect(lens).toBeVisible();
    /* The plays are under the Who row, which opens by itself while a play of the kind is up now and starts folded when all have ended; the opened box's words are on its row, so it is opened only if shut. */
    const who = lens.locator('.kb-lens-fold').first();
    if ((await who.getAttribute('aria-expanded')) === 'false') await who.click();
    await expect(who).toHaveAttribute('aria-expanded', 'true');
    return lens;
  };

  /**
   * Poison `gift-gear`: the open's answer that carries no gear (an open that names nothing inside), so the reveal and the Lens have nothing to say; fails at "the reveal names the gear".
   */
  test('a gear box: the author opens it, the reveal shows the gear and the Lens says it was given', async ({ page }) => {
    const held = await wrapHeld(page, 'author', 'gear');
    const box = article(page).locator('.dw-present-face');
    await plant(page, 'gift-gear', () => { const fake = (globalThis as unknown as E2eWindow).__kbFake; const was = fake.openGift; fake.openGift = async (id: string) => { const a = await was(id); return a.ok ? { ok: true as const, value: { ...a.value, did: 'landed' as const, inside: null } } : a; }; }, undefined);
    await openIt(page, box);
    const said = article(page).locator('.dw-present-outcome');
    await expect(said, 'the reveal names the gear').toContainText("You got Baseball Cap. It's in your wardrobe.", { timeout: 10_000 });
    await expect(said.locator('.dw-present-reveal img'), 'the gear is drawn').toBeVisible();
    await expect(article(page).getByRole('button', { name: BOX_NAME }), 'the box that was opened is no button').toHaveCount(0);
    await shot(page, '1-gear-reveal', article(page));
    await heardOpen(page);
    const lens = await lensRow(page);
    await expect(lens, 'the Lens says the gear was given').toContainText(/Opened by Spritey, .*: it held Baseball Cap, given to Spritey\./);
    /* The note is read in full on the row: not clipped by the row's width and not cut to an ellipsis. */
    const note = lens.locator('.kb-lens-compact-words', { hasText: /^Opened by Spritey/ });
    await expect(note).toBeVisible();
    const clipped = await note.evaluate((el) => ({ across: el.scrollWidth > el.clientWidth, down: el.scrollHeight > el.clientHeight, ellipsis: getComputedStyle(el).textOverflow === 'ellipsis' && getComputedStyle(el).overflow !== 'visible' }));
    expect(clipped, "the Lens shows the opened note in full").toEqual({ across: false, down: false, ellipsis: false });
    await shot(page, '4a-lens-gear-given');
  });

  /**
   * Poison `gift-card`: the open answers "landed" for a card that was to be given; fails at "the reveal names the card".
   */
  test('a card box: the author opens it, the reveal shows the card and the Lens says it was given', async ({ page }) => {
    await wrapHeld(page, 'author', 'card');
    const box = article(page).locator('.dw-present-face');
    await plant(page, 'gift-card', () => { const fake = (globalThis as unknown as E2eWindow).__kbFake; const was = fake.openGift; fake.openGift = async (id: string) => { const a = await was(id); return a.ok ? { ok: true as const, value: { ...a.value, did: 'landed' as const, inside: null } } : a; }; }, undefined);
    await openIt(page, box);
    const said = article(page).locator('.dw-present-outcome');
    await expect(said, 'the reveal names the card').toContainText("You got Whoops! It's in your hand.", { timeout: 10_000 });
    await expect(said.locator('.dw-present-reveal'), 'the card is drawn').toBeVisible();
    await shot(page, '2-card-reveal', article(page));
    await heardOpen(page);
    const lens = await lensRow(page);
    await expect(lens, 'the Lens says the card was given').toContainText(/Opened by Spritey, .*: it held Whoops!, given to Spritey\./);
    await shot(page, '4b-lens-card-given');
  });

  /**
   * Poison `gift-spring`: the open lands nothing (a "landed" answer with no gift); fails at "the Move draws on the post".
   * Poison `gift-spill`: a landed gift's fading box laid over its slot, as a given gift's is (#1844 O2); fails at "the fading box stays inside its slot".
   * Poison `gift-quiet`: the quiet slot's rule taken out of the page's stylesheet (#1844 F1); fails at "the quiet slot takes no room under the words".
   */
  test('a sprung Move: the author opens it, the Move lands, and the Lens says it was played on the post', async ({ page }) => {
    await wrapHeld(page, 'author', 'spring');
    const box = article(page).locator('.dw-present-face');
    await plant(page, 'gift-spring', () => { const fake = (globalThis as unknown as E2eWindow).__kbFake; fake.openGift = async (id: string) => ({ ok: true as const, value: { box: id, did: 'landed' as const, gift: null, why: null, inside: { card: 'whoops' } } }); }, undefined);
    await plant(page, 'gift-spill', () => { const st = document.createElement('style'); st.textContent = '.dw-present.is-fading.is-in-place { position: absolute !important; }'; document.head.append(st); }, undefined);
    await plant(page, 'gift-quiet', () => {
      for (const sheet of document.styleSheets) {
        const rules = [...sheet.cssRules];
        for (let i = rules.length - 1; i >= 0; i -= 1) if ((rules[i] as CSSStyleRule).selectorText === '.dw-present-slot.is-quiet') sheet.deleteRule(i);
      }
    }, undefined);
    /* #1844 O2: nothing takes a landed gift's place, so its box fades in the slot's flow: it never draws below the slot, nor below the post's content area, over what follows the post. The fade is
       450 ms, so it is measured in the page on the frame it starts, not by a round trip from here. */
    await article(page).evaluate((post) => {
      const w = globalThis as unknown as { __fading?: { box: number; height: number; slot: number; area: number } };
      /* The gift's landing redraws the post's effect, so the post is watched, not a slot it may replace. */
      const seen = new MutationObserver(() => {
        /* The box is drawn in the area's `surface` band over the room it keeps in the slot (Effect.tsx, `OnSurface`), so it is measured where it is drawn, against the slot that holds its room. */
        const b = post.querySelector('.dw-present-face.is-fading'), slot = post.querySelector('.dw-present-slot'), a = b?.closest('[data-kb-content-area]');
        if (!b || !slot || !a || w.__fading) return;
        const r = b.getBoundingClientRect();
        w.__fading = { box: r.bottom, height: r.height, slot: slot.getBoundingClientRect().bottom, area: a.getBoundingClientRect().bottom };
        seen.disconnect();
      });
      seen.observe(post, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    });
    await openIt(page, box);
    await expect(box, 'the box goes after its fade').toHaveCount(0, { timeout: 10_000 });
    const fading = await page.evaluate(() => (globalThis as unknown as { __fading?: { box: number; height: number; slot: number; area: number } }).__fading);
    expect(fading, 'the box faded').toBeDefined();
    expect(fading!.height, 'the fading box is drawn').toBeGreaterThan(0);
    expect(fading!.box, 'the fading box stays inside its slot').toBeLessThanOrEqual(fading!.slot + 0.5);
    expect(fading!.box, 'the fading box stays inside the content area').toBeLessThanOrEqual(fading!.area + 0.5);
    await expect.poll(() => article(page).locator('canvas.kb-whoops-ink, .kb-whoops').count(), { message: 'the Move draws on the post', timeout: 10_000 }).toBeGreaterThan(0);
    /* #1829: a gift that landed says no line; the post's marks and the Lens say what landed. */
    await expect(article(page).locator('.dw-present-outcome'), 'no outcome line for a gift that landed').toHaveCount(0);
    /* #1844 F1: with nothing to show, the slot takes no room under the words (present.css, `.dw-present-slot.is-quiet`). */
    await expect.poll(() => article(page).locator('.dw-present-slot').evaluate((el) => getComputedStyle(el).marginTop), { message: 'the quiet slot takes no room under the words' }).toBe('0px');
    /* #1844 O1: focus goes to the post's present mark, which says what became of the box, and not to the empty status region. */
    await expect(presentMark(page), 'focus goes to the present mark').toBeFocused();
    await shot(page, '3-spring-landed', article(page));
    await heardOpen(page);
    const lens = await lensRow(page);
    await expect(lens, 'the Lens says the Move was played').toContainText(/Opened by Spritey, .*: it held Whoops!, played on this post\./);
  });

  /**
   * Poison `gift-returned`: the open says the Move landed when it could not; fails at "the line says it went back".
   */
  test('a returned Move: the author opens it, it cannot land, and the line and the Lens say it went back', async ({ page }) => {
    await wrapHeld(page, 'author', 'returned');
    await plant(page, 'gift-returned', () => { const fake = (globalThis as unknown as E2eWindow).__kbFake; const was = fake.openGift; fake.openGift = async (id: string) => { const a = await was(id); return a.ok ? { ok: true as const, value: { ...a.value, did: 'landed' as const, why: null } } : a; }; }, undefined);
    /* The three Whoops! the post holds cover its box, so the author presses the Open the Lens offers on it. */
    await presentMark(page).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Open' }).click();
    /* The Lens's Open asks the box's own question, over the Lens. */
    await page.getByRole('dialog', { name: ASK.title }).getByRole('button', { name: ASK.yes }).click();
    await expect(page.getByRole('dialog')).toHaveCount(1);
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
    await expect(article(page).locator('.dw-present-outcome'), 'the line says it went back').toContainText("It went back to Mrs. Hooligan's hand.", { timeout: 10_000 });
    await shot(page, '3b-returned', article(page));
    await heardOpen(page);
    const lens = await lensRow(page);
    await expect(lens, 'the Lens names the return').toContainText(/it held Whoops!, which could not land: .*It went back to Mrs\. Hooligan\./);
  });

  /**
   * A second reader's page, open on the thread while the author opens the box, sees it leave and the mark stay with the Lens's words, and no reveal. The reader is signed in as another player; the author's open goes through the fake, which brings its Act to every page on the thread.
   * Poison `gift-reader`: a reveal drawn on the reader's page too (the one thing only the author's own page shows); fails at "the reader sees no reveal".
   */
  test('a second reader sees the box leave and the mark stay with the Lens\'s words, and no reveal', async ({ page }) => {
    const { box } = await wrapHeld(page, 'stranger', 'gear');
    await expect(article(page).locator('.dw-present')).toBeVisible();
    /* The author opens it from their own page; this page, signed in as the reader, is told by the thread's channel. The fake holds one session, so the page is the author's for the length of the open. */
    await page.evaluate(async (id) => {
      const w = globalThis as E2eWindow;
      const fake = w.__kbFake;
      const reader = (await fake.session()).account!;
      /* A switch of session is this test's device (a reader never makes one); the router reads the thread again for each account, and the newest wins. */
      fake.signInAs(w.__kbDemo.other);
      const opened = await fake.openGift(id);
      if (!opened.ok) throw new Error(opened.error);
      fake.signInAs(reader);
    }, box);
    await heardOpen(page);
    await plant(page, 'gift-reader', () => { const reveal = document.createElement('span'); reveal.className = 'dw-present-reveal'; reveal.textContent = 'Baseball Cap'; [...document.querySelectorAll('.kb-act-main')].find((m) => m.textContent?.includes('THE-WORDS-OF-THE-SEASON-TWO-POST'))!.append(reveal); }, undefined);
    await expect(article(page).locator('.dw-present'), 'the box leaves').toHaveCount(0, { timeout: 10_000 });
    await expect(article(page).locator('.dw-present-reveal, .dw-present-outcome'), 'the reader sees no reveal').toHaveCount(0);
    const lens = await lensRow(page);
    await expect(lens, 'the mark stays, with the Lens\'s words').toContainText(/Opened by Spritey, .*: it held Baseball Cap, given to Spritey\./);
  });

  /** The play form for Present For You, as a player who holds the box, a card to wrap and a piece of gear sees it on a page `width` CSS pixels wide. */
  async function openWrapForm(page: Page, width: number) {
    await page.setViewportSize(width === DESK.width ? DESK : { width, height: 1500 });
    quiet(page);
    /* The hand and the wardrobe are read when the app starts, so the player holds the box, a card to wrap and a piece of gear from the first frame, with every card's cue closed so none hangs off a mark. */
    await page.addInitScript((gear) => {
      let demo: unknown;
      Object.defineProperty(globalThis, '__kbDemo', {
        configurable: true,
        get: () => demo,
        set(v: { me: string }) {
          demo = v;
          const fake = (globalThis as E2eWindow).__kbFake;
          fake.seed.cards(v.me, { 'present-for-you': 1, whoops: 1 });
          fake.seed.gear(v.me, { [gear]: 1 });
          fake.seed.wallet(v.me, 900);
          for (const card of ['present-for-you', 'whoops', 'stick-around']) void fake.closeCue(card);
        },
      });
    }, GEAR);
    await page.goto('/b/general');
    await page.waitForFunction(() => '__kbFake' in globalThis);
    await page.evaluate(() => { const t = (globalThis as E2eWindow).__kbDemo.thread; history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.locator('article').first()).toBeVisible({ timeout: 20_000 });
    await page.getByRole('button', { name: /^Hand, \d+ postcards?$/ }).click();
    await armCard(page, /^Present For You\b/);
    await page.getByRole('button', { name: /^Play Present For You on post \d+$/u }).last().click();
    const dialog = page.getByRole('dialog', { name: 'Present For You' });
    await expect(dialog).toBeVisible();
    return dialog;
  }

  /**
   * An axe check over the play form with both tabs populated: Present For You chosen in the hand, a card in "Your hand" and a piece of gear in "Your wardrobe", each tab checked open.
   * Poison `gift-axe`: a radio with no label in the form; fails at axe's `label`.
   */
  test('axe finds nothing on the play form with both tabs', async ({ page }) => {
    const dialog = await openWrapForm(page, DESK.width);
    const hand = dialog.getByRole('tab', { name: /^Your hand \(\d+\)$/u });
    const wardrobe = dialog.getByRole('tab', { name: /^Your wardrobe \(\d+\)$/u });
    await expect(hand).toHaveAttribute('aria-selected', 'true');
    await expect(wardrobe).toBeEnabled();
    /* The defect: a choice with no name in the form. Fails at axe's `label`. */
    await plant(page, 'gift-axe', () => { const r = document.createElement('input'); r.type = 'radio'; document.querySelector('.dw-present-form')!.append(r); }, undefined);
    await settled(page, { loops: true });
    await shot(page, '5-wrap-form', dialog);
    expect(await violations(page), 'the form has no violation, its hand open').toEqual([]);
    await wardrobe.click();
    await expect(dialog.getByRole('tabpanel').getByRole('radio', { name: 'Baseball Cap' })).toHaveCount(1);
    await settled(page, { loops: true });
    expect(await violations(page), 'the form has no violation, its wardrobe open').toEqual([]);
  });

  /**
   * The play form fits the panel: no tab, tile, detail row or choice is wider than the panel that holds it, and the panel does not scroll sideways, on a desktop page and on a phone's width, with either tab open.
   * Poison `gift-fit`: a tile whose name will not wrap (a long unbreakable name) in the form; fails at "nothing runs past the panel".
   */
  for (const width of [DESK.width, 374]) {
    test(`the play form fits its panel at ${width}px wide`, async ({ page }) => {
      const dialog = await openWrapForm(page, width);
      const fits = () => dialog.evaluate((panel) => {
        const box = panel.getBoundingClientRect();
        const wide = [...panel.querySelectorAll<HTMLElement>('.dw-present-form, .dw-present-form *')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > box.right + 0.5; }).map((el) => `${el.className || el.tagName}: ${Math.round(el.getBoundingClientRect().right - box.right)}px past`);
        return { wide, scrolls: panel.scrollWidth > panel.clientWidth + 1 };
      });
      await expect(dialog.getByRole('tab', { name: /^Your wardrobe \(\d+\)$/u })).toBeVisible();
      /* A tile chosen, so its detail row is drawn too. */
      const tile = (name: string) => dialog.locator('label.dw-present-tile', { has: page.getByRole('radio', { name, exact: true }) });
      await tile('Whoops!').click();
      await plant(page, 'gift-fit', () => { const l = document.querySelector('.dw-present-tile-name')!; l.textContent = 'X'.repeat(80); (l as HTMLElement).style.whiteSpace = 'nowrap'; }, undefined);
      await settled(page, { loops: true });
      await shot(page, `5-wrap-form-${width}`, dialog);
      expect(await fits(), 'nothing runs past the panel').toEqual({ wide: [], scrolls: false });
      await dialog.getByRole('tab', { name: /^Your wardrobe \(\d+\)$/u }).click();
      await tile('Baseball Cap').click();
      await settled(page, { loops: true });
      expect(await fits(), 'nothing runs past the panel, its wardrobe open').toEqual({ wide: [], scrolls: false });
    });
  }
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ The order */

/**
 * The layers are drawn in the instance's order, outermost first (`InstanceUi.rowOrder`): the TV, the curtain, the smoke, the ads. Proved by what a pointer finds. The row's layers take no pointer of their own, so the case lets each take
 * one (a test-only style) and asks what is on top at a point each covers; the TV and the curtain are shown in turn (the curtain is drawn once the TV has opened), each over the row (the smoke's and the ads' layers are not drawn while a cover is shut, so the TV and the curtain are not hit-tested against them), and then the smoke over the ads.
 * Poison `order`: a cover that takes no pointer (a pointer passes through the TV to the row: fails at "first, the TV"); `order-ads`: the ads layer raised over the smoke (fails at "then the smoke, over the ads").
 */
test('the order: a post with Tune It Out, It\'s Curtains, Hot Box and AdFlock shows the TV first, then the curtain, then the smoke, then the ads', async ({ page }) => {
  await open(page, {
    plays: [
      { card: 'adflock', id: PLAY.ads, layer: 1 },
      { card: 'hot-box', id: PLAY.hotbox, layer: 2, config: { color: '#ff69b4' }, ends: true },
      { card: 'its-curtains', id: PLAY.curtains, layer: 3, config: { fabric: 'red' } },
      { card: 'tune-it-out', id: PLAY.tune, layer: 4 },
    ],
    neighbors: 1,
    words: LONG,
  });
  /* The test-only parts: each layer takes a pointer, and a planted layer is raised. */
  await page.evaluate(([smoke, ads]) => {
    const tick = () => document.querySelectorAll<HTMLElement>('.kb-row-layer').forEach((l) => {
      l.style.pointerEvents = 'auto';
      if (ads && l.dataset.kbCard === 'adflock') l.style.zIndex = '1000';
    });
    const covers = () => smoke && document.querySelectorAll<HTMLElement>('.kb-row-cover').forEach((c) => { c.style.pointerEvents = 'none'; });
    tick(); covers(); setInterval(() => { tick(); covers(); }, 30);
  }, [poisoned('order'), poisoned('order-ads')] as const);
  /** What is on top at a point of the row: the TV, the curtain, a layer by its card, an ad's window, or the post. */
  const topAt = (where: 'row' | 'ad') => grid(page).evaluate((g, at) => {
    const target = at === 'ad' ? [...g.querySelectorAll('.dw-ad')].at(-1)! : g;
    target.scrollIntoView({ block: 'center', behavior: 'instant' });
    const r = target.getBoundingClientRect();
    const el = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 120));
    return el?.closest('.dw-tune') ? 'tv' : el?.closest('.dw-curtain-button') ? 'curtain' : el?.closest('.dw-ad') ? 'ad' : el?.closest('.kb-row-layer') ? (el.closest('.kb-row-layer')!.getAttribute('data-kb-card') ?? 'layer') : 'post';
  }, where);
  await expect(set(page)).toBeVisible();
  expect(await topAt('row'), 'first, the TV').toBe('tv');
  expect(await windows(page).count(), 'no ad is dealt while a cover is shut').toBe(0);
  await lockTheSet(page, set(page), PLAY.tune);
  await expect(set(page)).toHaveCount(0, { timeout: 10_000 });
  await expect(page.locator('.kb-row-cover .dw-curtain-button')).toBeVisible();
  expect(await topAt('row'), 'then the curtain').toBe('curtain');
  expect(await windows(page).count(), 'still no ad under a shut curtain').toBe(0);
  await page.locator('.kb-row-cover .dw-curtain-button').click();
  await expect(cover(page)).toHaveCount(0, { timeout: 10_000 });
  await landed(page, 'the ads are dealt once the covers are open');
  expect(await topAt('ad'), 'then the smoke, over the ads').toBe('hot-box');
  /* And the ads are over the post itself: with the smoke's layer back to taking no pointer, a window is what is found. */
  await page.evaluate(() => { document.querySelectorAll<HTMLElement>('.kb-row-layer[data-kb-card="hot-box"]').forEach((l) => l.remove()); });
  expect(await topAt('ad'), 'and the ads over the post').toBe('ad');
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Axe */

/**
 * An axe check over a page with each card on its post (the settled page, the card's parts drawn: the heads, the terminal, the shut set, the flock, the box).
 * Poison `axe`: a button with no name on the page.
 */
const AXE: readonly (readonly [string, Setup])[] = [
  ['Heads Will Roll', { plays: [{ card: 'heads-will-roll', id: PLAY.heads }], reactions: ['thumbs-up', 'thumbs-up', 'fire'], neighbors: 1 }],
  ['Console Slog', { plays: [{ card: 'console-slog', id: PLAY.slog }], neighbors: 1 }],
  ['Tune It Out', { plays: [{ card: 'tune-it-out', id: PLAY.tune }], neighbors: 1 }],
  ['AdFlock', { plays: [{ card: 'adflock', id: PLAY.ads }], neighbors: 1, words: LONG }],
];
/** The seeds the AdFlock case also runs at, beside the e2e default: the ads land in different places, and one of them may land beside a forum link (#1428, #1479). */
const AD_SEEDS: readonly (string | undefined)[] = [undefined, 'a', 'b', 'c', 'd', 'e'];
for (const [name, setup] of AXE) {
  for (const seed of name === 'AdFlock' ? AD_SEEDS : [undefined]) {
    test(`axe finds nothing on a page with ${name}${seed ? ` (seed ${seed})` : ''}`, async ({ page }) => {
      await open(page, setup, DESK, seed);
      /* The defect: a control with no name on the page. Fails at axe's `button-name`. */
      await plant(page, 'axe', () => { const b = document.createElement('button'); b.style.cssText = 'width:44px;height:44px'; document.querySelector('main')!.append(b); }, undefined);
      if (name === 'AdFlock') await landed(page);
      if (name === 'Tune It Out') await expect(set(page)).toBeVisible();
      /* The set's snow holds an inline opacity between 0 and 1 for as long as it is up, which `settled` reads as an entrance that never ends (it is not a loop: the opacity is a constant of the dials): the page is waited for on its own condition, the snow drawn and two frames. */
      if (name === 'Tune It Out') { await expect(set(page).locator('canvas.dw-tune-snow')).toBeVisible(); await frames(page, 4); } else await settled(page, { loops: true });
      /* Two passes (e2e/axe.ts): the forum with the card's marked obstacles hidden (their layout kept), and the obstacles alone, with target size let go (their keyboard paths are held above). */
      expect(await pageViolations(page)).toEqual([]);
      if (name === 'AdFlock' || name === 'Heads Will Roll') expect(await obstacleCount(page), 'the card marks what it draws, so the second pass has something to judge').toBeGreaterThan(0);
      expect(await obstacleViolations(page)).toEqual([]);
    });
  }
}

test('axe finds nothing on a page with Present For You', async ({ page }) => {
  await wrapAndOpenAs(page, 'stranger');
  await expect(article(page).locator('.dw-present')).toBeVisible();
  await plant(page, 'axe', () => { const b = document.createElement('button'); b.style.cssText = 'width:44px;height:44px'; document.querySelector('main')!.append(b); }, undefined);
  await settled(page, { loops: true });
  expect(await violations(page)).toEqual([]);
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ You Were Saying? */

/**
 * You Were Saying?'s tail moved to Verdana (design 3.4), and its cursor's offset (`tail.css`, `.dw-ywst-cursor::before`, `bottom: 0.06em`) was derived from Verdana's metrics, not measured: the empty inline the block hangs from
 * ends where its font's line descends, the block's bottom wants to be where `.dw-ywst-place` ends (0.15em under the baseline), so the offset is the difference. Measured here in the browser: within 0.04em of the CSS's.
 * The machine's Chromium may not have Verdana: the face that stands in is read from the page (CDP's platform fonts) and named in the failure message.
 * Poison `yws-offset`: Courier's offset (0.15em) in the CSS, which is more than 0.04em off whatever stands in for Verdana.
 */
test('You Were Saying?: the tail cursor\'s offset puts its block on the place\'s bottom, within 0.04em', async ({ page }) => {
  await page.setViewportSize(DESK);
  await page.goto('/?fixture=boards&story=boards-20-you-were-saying--one-light');
  await page.waitForSelector('[data-kb-tail]');
  await page.evaluate(() => document.fonts.ready);
  /* Held at its end: wait for the tail to be typed, so the cursor stands at the end of the run, over the place. */
  await expect.poll(() => page.locator('.dw-ywst-place').count()).toBeGreaterThan(0);
  /* The defect: the offset of Courier's metrics (0.15em) in the CSS. Fails at the measured offset. */
  await plant(page, 'yws-offset', () => { const st = document.createElement('style'); st.textContent = '.dw-ywst-cursor::before { bottom: 0.15em !important; }'; document.head.append(st); }, undefined);
  const m = await page.evaluate(() => {
    const cursor = document.querySelector('.dw-ywst-cursor:not([data-kb-mid])') ?? document.querySelector('.dw-ywst-cursor')!;
    const place = document.querySelector('.dw-ywst-place')!;
    const fs = parseFloat(getComputedStyle(cursor).fontSize);
    const c = cursor.getBoundingClientRect();
    const p = place.getBoundingClientRect();
    const css = parseFloat(getComputedStyle(cursor, '::before').bottom) / fs;
    return { fs, cursorBottom: c.bottom, placeBottom: p.bottom, offsetEm: (c.bottom - p.bottom) / fs, css, family: getComputedStyle(cursor).fontFamily };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
  const doc = await cdp.send('DOM.getDocument');
  const node = await cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '[data-kb-tail]' });
  const fonts = await cdp.send('CSS.getPlatformFontsForNode', { nodeId: node.nodeId });
  const face = fonts.fonts.map((f) => f.familyName).join(', ');
  console.log(`You Were Saying? cursor: measured offset ${m.offsetEm.toFixed(3)}em at ${m.fs}px (css ${m.css.toFixed(3)}em), the face used: ${face}`);
  expect(Math.abs(m.offsetEm - m.css), `the measured offset ${m.offsetEm.toFixed(3)}em against the CSS's ${m.css.toFixed(3)}em, in ${face}`).toBeLessThanOrEqual(0.04);
});
