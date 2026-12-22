import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { slogTyped } from './boxes.ts';
import { settled } from './settled.ts';
import { SMOKE } from '../instances/divided-world/ui/hot-box/smoke.ts';

/**
 * An obstacle blocks only what it sits on, in a browser (docs/plans/2026-11-29-obstacles-block-what-they-cover-plan.md, Task 8; design
 * docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md): a card that covers part of a post's words stops a reader only at the words it covers, and what lies clear of it is pressed,
 * tabbed to, read out, selected, copied and quoted as on any post. The parts are Vitest's (engine/ui/cards/{obscure,press-gate,judge,copy,shown}, the Whoops!, Hot Box and Console Slog effects);
 * what is here is what only a browser decides: a real touch, a real mouse press, a real Tab, a real selection and its clipboard, and the accessibility tree.
 *
 * Seeded as e2e/season-two-cards.spec.ts is: a thread through `__kbFake` with a post by Spritey, the cards cast by a third player's character, so the reader (the demo's player) owns none of it.
 * Each case names the defect that turns it red, its poison, and `KB_POISON=<key>[,<key>]` (or `all`) plants it. A poison plants the defect in the page and never removes the card or skips the action: the case fails at the
 * assertion its comment names. Every key is in `POISON_KEYS`: a key the run is given that is not there fails the run, so a misspelled poison cannot pass for a green case.
 */
const POISON_KEYS = ['gate-stuck', 'gate-open', 'sweep-closes', 'rest-px', 'copy-all', 'spans-open', 'tip-measured', 'load-unheard', 'select-reading'] as const;
const POISONED = new Set((process.env.KB_POISON ?? '').split(',').filter(Boolean));
for (const key of POISONED) if (key !== 'all' && !(POISON_KEYS as readonly string[]).includes(key)) throw new Error(`KB_POISON names "${key}", which is no poison of e2e/obstacles.spec.ts: ${POISON_KEYS.join(', ')}`);
const poisoned = (key: (typeof POISON_KEYS)[number]): boolean => POISONED.has(key) || POISONED.has('all');
test.use({ bypassCSP: true });

const DESK = { width: 1280, height: 800 } as const;
const PHONE = { width: 390, height: 844 } as const;

const PLAY = { slog: '00000000-0000-4000-8000-000000000c01', hotbox: '00000000-0000-4000-8000-000000000c02', whoops: '00000000-0000-4000-8000-000000000c03' } as const;
const TAG = 'THE-WORDS-OF-THE-OBSTACLES-POST';
const SLOG_WORDS = `${TAG} The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings. Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions. Thank you for reading, and good night.`;
/** The link the smoke sits over: a address nothing serves, answered by the case's own route so a click that opens it can be counted. */
const SMOKE_LINK = 'https://links.test/under-the-smoke';
const SMOKE_WORDS = `${TAG} The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used [url=${SMOKE_LINK}]defaults[/url] there. Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions. Thank you for reading, and good night.`;
/** Three lines, each one line wide at the desktop's width; the second holds a link, and so does the third. */
/** Nine paragraphs, a link to its own address mid-way along each (`line-1` to `line-9`): the splat covers the post's middle, and the case picks the covered link nearest its center to scrub and one far from it to leave inked. */
const LINE_LINK = (n: number) => `https://links.test/line-${n}`;
const WHOOPS_WORDS = `${TAG} start\n\n` + Array.from({ length: 9 }, (_, i) => `line ${i + 1} has some words before [url=${LINE_LINK(i + 1)}]link ${i + 1}[/url] and some after it`).join('\n\n');

interface Play { readonly card: string; readonly id: string; readonly layer: number; readonly config?: Readonly<Record<string, unknown>>; readonly ends?: boolean }

/** Plants a defect in the page when the case is poisoned that way: `fn` runs in the page with `arg`. */
const plant = async <A>(page: Page, key: (typeof POISON_KEYS)[number], fn: (arg: A) => void, arg: A): Promise<void> => { if (poisoned(key)) await page.evaluate(fn as never, arg as never); };

const article = (page: Page) => page.locator('article', { has: page.locator('.kb-act-main', { hasText: TAG }) }).last();
const area = (page: Page) => article(page).locator('.kb-act-main[data-kb-content-area]').first();
const wordsBox = (page: Page) => article(page).locator('[data-kb-words-box]').first();

/** The page's sound is off, once for the page. */
const quieted = new WeakSet<Page>();
function quiet(page: Page): void {
  if (quieted.has(page)) return;
  quieted.add(page);
  void page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
}

/** Seeds a thread with the post and its plays through the fake, and opens it in the app. Returns once the post is drawn. */
async function open(page: Page, plays: readonly Play[], words: string, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  quiet(page);
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(({ plays, words }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { characters } = w.__kbDemo;
    const made = fake.seed.thread('general', characters.spritey, 'Obstacles', 'The thread the obstacles are on.');
    const post = fake.seed.post(made.thread, characters.spritey, words);
    const caster = fake.seed.character(fake.seed.account('obstacles-caster', { seasoned: true }), 'Casty', 'face');
    plays.forEach((p) => {
      const end = p.ends ? { ends: new Date(Date.now() + 3 * 86_400_000).toISOString(), at: Date.now() } : {};
      fake.seed.card(caster, post, p.card, { layer: p.layer, live: true, config: p.config ?? {}, message: 'Obstacles', id: p.id, ...end });
    });
    return made.thread;
  }, { plays, words });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(article(page)).toBeVisible({ timeout: 20_000 });
  /* The post is marked, so that a plant in the page finds this post's words box and not the thread opener's. */
  await article(page).evaluate((el) => el.setAttribute('data-obstacles-post', ''));
  await page.evaluate(() => document.fonts.ready);
  await article(page).scrollIntoViewIfNeeded();
}

/** What Tab reaches, one stop at a time, from the start of the post until focus leaves it (or `limit` stops): each stop's href, or its tag and label. */
async function tabThrough(page: Page, limit: number): Promise<string[]> {
  await article(page).evaluate((el) => { (document.activeElement as HTMLElement | null)?.blur(); el.setAttribute('data-kb-tab-start', ''); const s = getSelection()!; s.removeAllRanges(); const r = document.createRange(); r.setStart(el, 0); r.collapse(true); s.addRange(r); });
  const seen: string[] = [];
  for (let i = 0; i < limit; i++) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      return { here: !!e.closest('[data-kb-tab-start]'), name: e.getAttribute('href') ?? `${e.tagName} ${e.getAttribute('aria-label') ?? ''}` };
    });
    if (!stop || !stop.here) break;
    seen.push(stop.name);
  }
  return seen;
}

const HOT_BOX: Play = { card: 'hot-box', id: PLAY.hotbox, layer: 2, config: { color: '#ff69b4' }, ends: true };
const smokeLink = (page: Page) => wordsBox(page).locator('a');

/** The middle of the first line box of the words' link (a link may wrap), in the viewport. */
const linkPoint = (page: Page) => smokeLink(page).evaluate((el) => { const r = el.getClientRects()[0]!; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });

/**
 * Records the links a click would open. A click that reaches the window with its default not prevented is one the browser would navigate on (the links have no target, so it would leave the app and end the case); the recorder
 * prevents it and notes the address. A press the engine's gate swallowed is stopped on the words box, in capture, and never gets here.
 */
async function armOpens(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (globalThis as unknown as { __opens: string[] }).__opens = seen;
    window.addEventListener('click', (e) => { const a = (e.target as Element | null)?.closest('a[href]'); if (a && !e.defaultPrevented) { seen.push(a.getAttribute('href')!); e.preventDefault(); } });
  });
  return () => page.evaluate(() => [...(globalThis as unknown as { __opens: string[] }).__opens]);
}

/**
 * Hot Box under Console Slog, on a phone with a finger: a first tap on smoke clears it and types nothing, a second tap at the same spot within the touch's hold lands and types, and tapping on types more.
 * Poison `gate-stuck`: the words box made `inert` again after it is drawn (the old all-or-nothing cover). The second tap's assertion goes red: nothing is typed.
 */
test.describe('Hot Box on a phone', () => {
  test.use({ hasTouch: true });

  test('Console Slog under Hot Box: a first tap types nothing, a second at the same spot types, and ten taps type more', async ({ page }) => {
    await open(page, [{ card: 'console-slog', id: PLAY.slog, layer: 1 }, HOT_BOX], SLOG_WORDS, PHONE);
    const bar = area(page).locator('.dw-slog-bar');
    const out = area(page).locator('[data-kb-slog-out]');
    await expect(bar).toBeVisible();
    await expect.poll(() => slogTyped(out), { message: 'nothing is typed at first' }).toBe(0);
    const at = await bar.evaluate((el) => { el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 120), y: r.top + r.height / 2 }; });
    /* The defect: the words box is made inert again, as soon as it is drawn and each time it is redrawn. Fails at "the second tap types". */
    await plant(page, 'gate-stuck', () => { const box = () => document.querySelector<HTMLElement>('[data-obstacles-post] [data-kb-words-box]'); setInterval(() => { const b = box(); if (b && !b.inert) b.inert = true; }, 20); }, undefined);
    await page.touchscreen.tap(at.x, at.y);
    await page.waitForTimeout(300);
    expect(await slogTyped(out), 'a first tap on smoke clears it and types nothing').toBe(0);
    await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => slogTyped(out), { message: 'the second tap types' }).toBeGreaterThan(0);
    const one = await slogTyped(out);
    for (let i = 0; i < 10; i++) await page.touchscreen.tap(at.x, at.y);
    await expect.poll(() => slogTyped(out), { message: 'ten more taps type more' }).toBeGreaterThan(one);
  });
});

/** The first `word` in the post's words, scrolled to the middle of the viewport: its middle, and its left and right edges, in viewport px. */
const wordPoint = (page: Page, word: string) => wordsBox(page).evaluate((root, word) => {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const i = (n.nodeValue ?? '').indexOf(word);
    if (i < 0) continue;
    n.parentElement!.scrollIntoView({ block: 'center' });
    const r = document.createRange();
    r.setStart(n, i);
    r.setEnd(n, i + word.length);
    const b = r.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, left: b.left, right: b.right };
  }
  throw new Error(`"${word}" is not in the post's words`);
}, word);

/**
 * Whether the piece that holds `word` (which the words hold once) is left out of a selection. The piece is found by its word and not by a point on the screen: once a selection stands, the Quote button is offered beside it, and it can
 * lie over the word asked about (#2093).
 */
const leftOut = (page: Page, word: string) => wordsBox(page).evaluate((root, word) => {
  const piece = [...root.querySelectorAll('[data-kb-at]')].filter((el) => (el.textContent ?? '').includes(word)).at(-1);
  if (!piece) throw new Error(`no piece of words holds "${word}"`);
  const style = getComputedStyle(piece);
  return (style.userSelect || style.webkitUserSelect) === 'none';
}, word);

/** The piece of words at a point as the browser has it: whether a selection leaves it out (its computed `user-select`) and whether a screen reader is kept from it (`aria-hidden`). */
const pieceAt = (page: Page, p: { x: number; y: number }) => page.evaluate((p) => {
  const piece = document.caretRangeFromPoint(p.x, p.y)?.startContainer.parentElement?.closest('[data-kb-at]');
  if (!piece) throw new Error('no piece of words at the point');
  const style = getComputedStyle(piece);
  return { unselectable: (style.userSelect || style.webkitUserSelect) === 'none', unread: piece.getAttribute('aria-hidden') === 'true' };
}, p);

/** The defect of issue #1936: a selection judged by `reading`, as Tab and a screen reader are, so the words a pointer's clearing shows are held out of it. */
const plantSelectReading = (page: Page) => plant(page, 'select-reading', () => { const s = document.createElement('style'); s.textContent = '[data-kb-unread] { -webkit-user-select: none !important; user-select: none !important; }'; document.head.append(s); }, undefined);

/**
 * Hot Box, a mouse, a selection (issue #1936): a selection is judged by `at`, as a press is, so a drag that starts where the mouse has cleared the smoke selects the words it shows, which a screen reader still
 * does not hear (the pointer's clearings never count for reading), and a word far from the clearing stays out of a selection.
 * Poison `select-reading`: the words a screen reader does not hear are held out of a selection too. The selection's assertion goes red: nothing is selected.
 */
test('Hot Box: a drag that starts in the mouse\'s clearing selects the words it shows, and a word under the smoke stays out of a selection', async ({ page }) => {
  await open(page, [HOT_BOX], SMOKE_WORDS, DESK);
  await plantSelectReading(page);
  const p = await wordPoint(page, 'contest');
  await settled(page, { loops: true });
  /* From just inside the word's first letter, where the mouse comes to rest and holds its clearing, to just past its last. */
  const start = { x: p.left + 1, y: p.y };
  await page.mouse.move(start.x - 30, start.y, { steps: 4 });
  await page.mouse.move(start.x, start.y, { steps: 4 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  await page.mouse.move(p.right + 2, p.y, { steps: 8 });
  await page.mouse.up();
  const selected = await page.evaluate(() => getSelection()?.toString() ?? '');
  expect(selected, 'a drag in the clearing selects the words it shows').toContain('contest');
  expect(await pieceAt(page, p), 'the clearing\'s words are selectable and still not read out').toEqual({ unselectable: false, unread: true });
  expect(await leftOut(page, 'slopes'), 'a word under the smoke, far from the clearing, stays out of a selection').toBe(true);
});

/**
 * Hot Box, a mouse, a select-all (issue #1949, 2): a press judges a selection against the clearing it lands in, and that judgment is not left standing once the clearing has closed. A selection begun any other way (here
 * Ctrl+A, long after the press) is judged again as it starts, so the smoke that has rolled back over the word keeps it out of the selection.
 * Unpoisoned, it is red on the defect itself: with no judgment at a selection's start, the word's piece stays selectable from the press.
 */
test('Hot Box: a select-all once the mouse\'s clearing has closed leaves the smoke-covered word out of the selection', async ({ page }) => {
  await open(page, [HOT_BOX], SMOKE_WORDS, DESK);
  const p = await wordPoint(page, 'contest');
  await settled(page, { loops: true });
  /* The mouse rests on the word and presses there without dragging: the press is judged in its clearing, so the word is drawn selectable. */
  await page.mouse.move(p.x - 30, p.y, { steps: 4 });
  await page.mouse.move(p.x, p.y, { steps: 4 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  await page.mouse.up();
  expect((await pieceAt(page, p)).unselectable, 'the press drew the word in its clearing selectable').toBe(false);
  /* The clearing goes: the pointer leaves the row while the mouse stays where it is, and the clearing and its wake roll shut (as the link case does). */
  await article(page).locator('.kb-act-grid').first().evaluate((grid) => { grid.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' })); });
  await page.waitForTimeout(SMOKE.roll + SMOKE.wake + 500);
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
  await page.keyboard.press('Control+a');
  expect((await pieceAt(page, p)).unselectable, 'a select-all made once the clearing has closed leaves the word under the smoke out').toBe(true);
});

/**
 * Hot Box, a mouse, a selection the clearing closes under (issue #1949, the owner's answer): Hot Box's cover says its `reading` is a faster `at` once nothing a pointer opened is open, so the post stops being split as the clearing
 * rolls shut. The stretch the selection lies on waits as it did while the post was split, so the words selected in the clearing stay selected when the mouse has gone and the clearing has closed.
 * Red where a post that stops being split draws its one judgment at once: the selection's pieces are re-cut under the smoke and the selection is lost.
 */
test('Hot Box: words selected in the mouse\'s clearing stay selected once the mouse has gone and the clearing has closed', async ({ page }) => {
  await open(page, [HOT_BOX], SMOKE_WORDS, DESK);
  const p = await wordPoint(page, 'contest');
  await settled(page, { loops: true });
  const start = { x: p.left + 1, y: p.y };
  await page.mouse.move(start.x - 30, start.y, { steps: 4 });
  await page.mouse.move(start.x, start.y, { steps: 4 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  await page.mouse.move(p.right + 2, p.y, { steps: 8 });
  await page.mouse.up();
  const selected = await page.evaluate(() => getSelection()?.toString() ?? '');
  expect(selected).toContain('contest');
  /* The mouse goes off the post (as it would to a menu), and the clearing and its wake roll shut. */
  await page.mouse.move(5, 5, { steps: 6 });
  await article(page).locator('.kb-act-grid').first().evaluate((grid) => { grid.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' })); });
  await page.waitForTimeout(SMOKE.roll + SMOKE.wake + 500);
  expect(await page.evaluate(() => getSelection()?.toString() ?? ''), 'the selection is unchanged').toBe(selected);
  /* Let go, the post settles to its one judgment: the word is under the smoke again. */
  await page.evaluate(() => { getSelection()?.removeAllRanges(); });
  await expect.poll(async () => (await pieceAt(page, p)).unselectable, { message: 'once the selection has gone the smoke covers the word again' }).toBe(true);
});

/** A thread of `MANY` posts, each under its own Hot Box, opened in the app. Returns once every post's smoke is judged. */
const MANY = 6;
const MANY_TAG = (i: number) => `MANY-HOT-BOX-POST-${i}`;
const manyBoxes = (page: Page) => page.locator('article', { has: page.locator('.dw-hotbox') }).locator('[data-kb-words-box]');
async function openMany(page: Page) {
  await page.setViewportSize(DESK);
  quiet(page);
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(({ n, tags }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { characters } = w.__kbDemo;
    const made = fake.seed.thread('general', characters.spritey, 'Many smokes', 'The thread the smokes are on.');
    const caster = fake.seed.character(fake.seed.account('many-caster', { seasoned: true }), 'Casty', 'face');
    for (let i = 0; i < n; i++) {
      const post = fake.seed.post(made.thread, characters.spritey, `${tags[i]} The physics in the original engine were never the problem, and the contest entries all used the defaults.`);
      fake.seed.card(caster, post, 'hot-box', { layer: 2, live: true, config: { color: '#ff69b4' }, message: 'Many', id: `00000000-0000-4000-8000-0000000d${String(i).padStart(4, '0')}`, ends: new Date(Date.now() + 3 * 86_400_000).toISOString(), at: Date.now() });
    }
    return made.thread;
  }, { n: MANY, tags: Array.from({ length: MANY }, (_, i) => MANY_TAG(i)) });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(manyBoxes(page)).toHaveCount(MANY, { timeout: 20_000 });
  await expect.poll(() => manyBoxes(page).evaluateAll((boxes) => boxes.filter((b) => b.querySelector('[data-kb-covered]')).length), { timeout: 20_000 }).toBe(MANY);
}
/** Starts a selection in the document and counts, for each post's words box, the measures (`Range.getClientRects`) a judgment of its words made while the start was heard. */
const judgedOnStart = (page: Page) => page.evaluate(() => {
  const boxes = [...document.querySelectorAll('article')].filter((a) => a.querySelector('.dw-hotbox')).map((a) => a.querySelector('[data-kb-words-box]')!);
  const counts = new Map<Element, number>();
  const measure = Range.prototype.getClientRects;
  Range.prototype.getClientRects = function (this: Range) {
    const n = this.commonAncestorContainer;
    const box = (n instanceof Element ? n : n.parentElement)?.closest('[data-kb-words-box]');
    if (box) counts.set(box, (counts.get(box) ?? 0) + 1);
    return measure.call(this);
  };
  try { document.body.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); } finally { Range.prototype.getClientRects = measure; }
  return boxes.map((b) => counts.get(b) ?? 0);
});

/**
 * Hot Box, a page of posts nobody has touched (issue #1949, option (b), the owner's named case): each post's cover says its `reading` is a faster `at`, so no post is split and a selection's start judges none of them. A post
 * with a live clearing (the mouse resting on it) is split, and it alone is judged again as the selection starts.
 * Red where every Hot Box post is split: each is judged at every selection's start.
 */
test('Hot Box: a page of untouched Hot Box posts pays nothing on selectstart, and a post with a live clearing still re-judges', async ({ page }) => {
  await openMany(page);
  await settled(page, { loops: true });
  expect(await judgedOnStart(page), 'no untouched post is judged').toEqual(Array.from({ length: MANY }, () => 0));
  const live = 2;
  const box = manyBoxes(page).nth(live);
  await box.scrollIntoViewIfNeeded();
  const r = (await box.boundingBox())!;
  /* Straight to the post, crossing no other: one move there, then a few within it. */
  await page.mouse.move(r.x + r.width / 3, r.y + r.height / 2, { steps: 1 });
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 4 });
  await page.waitForTimeout(200);
  const counts = await judgedOnStart(page);
  expect(counts[live], 'the post with a live clearing is judged again').toBeGreaterThan(0);
  expect(counts.filter((_, i) => i !== live), 'and none of the others').toEqual(Array.from({ length: MANY - 1 }, () => 0));
});

/**
 * Hot Box on a phone, a selection (issue #1936): a long-press that lands in a clearing an earlier touch left open is judged when it lands, so the words there are selectable when the browser's own selection
 * begins, and a word under the smoke is not. A headless Chromium makes no selection from a long-press at all (with no cover either), so this reads what the renderer drew once the second touch landed, which is what the
 * browser's selection then follows; dragging a selection's handles is checked on a device.
 * Poison `select-reading`: as above. The second assertion goes red: the clearing's words are held out of a selection.
 */
test.describe('Hot Box on a phone, selecting', () => {
  test.use({ hasTouch: true, isMobile: true });

  test('a long-press in a clearing an earlier touch left open lands on selectable words, and smoke far from it does not', async ({ page }) => {
    await open(page, [HOT_BOX], SMOKE_WORDS, PHONE);
    await plantSelectReading(page);
    const p = await wordPoint(page, 'contest');
    await settled(page, { loops: true });
    expect((await pieceAt(page, p)).unselectable, 'a word under the smoke is held out of a selection').toBe(true);
    await page.touchscreen.tap(p.x, p.y);
    await page.waitForTimeout(300);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    const landed = await pieceAt(page, p);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(landed, 'the long-press lands on words that can be selected, still not read out').toEqual({ unselectable: false, unread: true });
    expect(await leftOut(page, 'slopes'), 'a word under the smoke, far from the clearing, stays out of a selection').toBe(true);
  });

  /*
   * Issue #1949, the owner's answer: a first touch on a post nobody has touched opens a clearing, which makes the post split partway through the press. The press was noted as it landed, so the post is judged with its stamp then,
   * and the clearing the press itself opened does not make the words under it selectable for the selection it starts.
   * Red where a post that becomes split partway through a press is judged with no stamp: the press's own clearing counts.
   */
  test('a first long-press on an untouched post does not make selectable the words its own clearing opens', async ({ page }) => {
    await open(page, [HOT_BOX], SMOKE_WORDS, PHONE);
    const p = await wordPoint(page, 'contest');
    await settled(page, { loops: true });
    expect((await pieceAt(page, p)).unselectable).toBe(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await page.waitForTimeout(300);
    const landed = await pieceAt(page, p);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(landed.unselectable, 'the words under the press\'s own clearing stay out of its selection').toBe(true);
  });

  /* The same with a finger that drifts a few px while it is held: the clearing that moves with it, and its wake, are still the press's own when the words are judged again during the press. */
  test('a first long-press that drifts a few px does not make selectable the words its own clearing opens', async ({ page }) => {
    await open(page, [HOT_BOX], SMOKE_WORDS, PHONE);
    const p = await wordPoint(page, 'contest');
    await settled(page, { loops: true });
    expect((await pieceAt(page, p)).unselectable).toBe(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x - 4, y: p.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x - 2, y: p.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: p.x, y: p.y }] });
    await page.waitForTimeout(300);
    /* Something judges the words again while the finger is down (a picture in the words loading, which the engine hears in capture): the drifted clearing is judged as the press's own. */
    await wordsBox(page).evaluate((box) => { box.firstElementChild!.dispatchEvent(new Event('load')); });
    await page.waitForTimeout(100);
    const landed = await pieceAt(page, p);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(landed.unselectable, 'the words under the drifted clearing stay out of its selection').toBe(true);
  });

  /* Android's long-press: the browser's selection takes the gesture over, so the press gets its pointercancel before that selection's selectstart, which is still the press's own. */
  test('a first long-press cancelled before its selectstart does not make selectable the words its own clearing opens', async ({ page }) => {
    await open(page, [HOT_BOX], SMOKE_WORDS, PHONE);
    const p = await wordPoint(page, 'contest');
    await settled(page, { loops: true });
    expect((await pieceAt(page, p)).unselectable).toBe(true);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: p.x, y: p.y }] });
    await page.waitForTimeout(300);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    await wordsBox(page).evaluate((box) => { box.firstElementChild!.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true })); });
    await page.waitForTimeout(100);
    expect((await pieceAt(page, p)).unselectable, 'the words under the cancelled press\'s clearing stay out of its selection').toBe(true);
  });
});

/**
 * Hot Box, a mouse, a link in the words: with the mouse resting at the link its clearing is open there, and a click opens it; with that clearing gone (the mouse left the row and the clearing rolled shut) a press at the same
 * spot is a press on smoke, so the link opens nothing.
 * Poison `gate-open`: the press gate's listener never stands (`pressCovered` is never true, nothing is swallowed). The second click's assertion goes red: the link opened.
 */
test('Hot Box: a click on a link opens it where the mouse has cleared the smoke, and not once the clearing has closed', async ({ page }) => {
  /* The defect: the press gate's `pointerdown` listener (and with it the swallowing of the press's other events) is never added on the words box. It has to be in before the post draws, so it is an init script. */
  if (poisoned('gate-open')) await page.addInitScript(() => {
    const add = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: unknown[]) {
      if (type === 'pointerdown' && this instanceof HTMLElement && this.hasAttribute('data-kb-words-box') && (rest[1] === true || (typeof rest[1] === 'object' && (rest[1] as AddEventListenerOptions | null)?.capture))) return;
      return (add as (...a: unknown[]) => void).call(this, type, ...rest);
    } as typeof add;
  });
  await open(page, [HOT_BOX], SMOKE_WORDS, DESK);
  const opened = await armOpens(page);
  const link = smokeLink(page);
  await expect(link).toBeVisible();
  await link.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settled(page, { loops: true });
  const at = await linkPoint(page);
  /* The mouse comes in over a few moves and rests: the smoke is drawn and its pointer heard a moment after the scroll. */
  await page.mouse.move(at.x - 20, at.y, { steps: 4 });
  await page.mouse.move(at.x + 5, at.y + 3, { steps: 5 });
  await page.mouse.move(at.x, at.y, { steps: 4 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(opened, { message: 'a click where the mouse has cleared the smoke opens the link' }).toEqual([SMOKE_LINK]);
  /* The clearing goes: the pointer leaves the row (the model's own `pointerleave`) while the mouse stays where it is, and the clearing and its wake roll shut. */
  await article(page).locator('.kb-act-grid').first().evaluate((grid) => { grid.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse' })); });
  await page.waitForTimeout(SMOKE.roll + SMOKE.wake + 500);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(800);
  expect(await opened(), 'a click on the same link with no clearing there opens nothing more').toEqual([SMOKE_LINK]);
});

/**
 * Hot Box, the keyboard: Tab never reaches a link under smoke. "Wave the smoke" held past the link's line and let go keeps that line open, the last one read out (issue #1356's answer), and once the roll has passed (the pointer's clearings never count for Tab) Tab reaches the link.
 * The hold is let go on the read-out, not the moment the link opens: the clearing can open a link on the next line before the sweep reaches it, and a page under load lets go a beat late, past it.
 * On a phone, where the Lens does not stand beside the post; the desktop's case, where it does, is below.
 * Poison `sweep-closes`: the sweep's resting clearing closed on release (the link is taken out of the Tab order again once the control is let go). The Tab assertion after the release goes red.
 */
test('Hot Box: Tab never reaches a link under smoke, and reaches it once the held sweep has passed and been let go', async ({ page }) => {
  await open(page, [HOT_BOX], SMOKE_WORDS, PHONE);
  const link = smokeLink(page);
  await expect(link).toBeVisible();
  const before = await tabThrough(page, 25);
  expect(before.filter((s) => s.includes(SMOKE_LINK)), 'Tab does not reach the link under smoke').toHaveLength(0);
  await article(page).locator('.kb-mark[data-kb-card="hot-box"]:not(.kb-ghost-mark)').click();
  const wave = page.getByRole('button', { name: 'Wave the smoke' });
  await expect(wave).toBeVisible();
  await page.mouse.move(5, 5);
  await wave.focus();
  await page.keyboard.down('Enter');
  /* The sweep travels the lines at its pace: the link is open to a reader who tabs once it reaches it (the engine has put the link back in the order), and it is let go once the link's line has been read out. */
  await expect.poll(() => link.evaluate((el) => el.getAttribute('tabindex')), { message: 'the sweep reaches the link', timeout: 60_000, intervals: [30] }).not.toBe('-1');
  await expect.poll(() => article(page).locator('.dw-hotbox [aria-live="polite"]').textContent(), { message: 'the link\'s line is read out', timeout: 30_000, intervals: [30] }).toContain('defaults');
  await page.keyboard.up('Enter');
  /* The Lens is a dialog, and Tab stays inside it: it is closed for the Tab to reach the post. */
  await page.keyboard.press('Escape');
  await expect(wave).toHaveCount(0);
  /* The defect: the sweep's resting clearing closes on release, so the link is out of the Tab order again. Fails at "Tab reaches the link once the sweep has passed". */
  await plant(page, 'sweep-closes', () => { const a = document.querySelector<HTMLElement>('[data-obstacles-post] [data-kb-words-box] a')!; setInterval(() => a.setAttribute('tabindex', '-1'), 10); }, undefined);
  await page.waitForTimeout(SMOKE.roll + 300);
  const after = await tabThrough(page, 25);
  expect(after.filter((s) => s.includes(SMOKE_LINK)).length, 'Tab reaches the link once the sweep has passed and been let go').toBeGreaterThan(0);
});

/** Two short lines after a long paragraph, each a link: at the desktop's width with the Lens open, the paragraph wraps to more lines than with it shut, so the two lines stand lower while the sweep is held than once the Lens closes. */
const READ_LINK = 'https://links.test/the-line-read-out';
const STOP_LINK = 'https://links.test/the-line-it-stopped-on';
const REST_WORDS = `${TAG} ${'The physics in the original engine were never the problem, and I will say so again and again. '.repeat(9)}\n\nThe line read out holds [url=${READ_LINK}]this link[/url] here.\nThe line it stopped on holds [url=${STOP_LINK}]that link[/url] here.\n\n${'I played forty of the contest entries last weekend, and the ones that felt good all used the defaults. '.repeat(4)}`;

/**
 * Hot Box, the keyboard, at the desktop's width: the Lens stands beside the post and narrows it while Wave the smoke is held, and the post widens back when it closes. The sweep is held until the line holding
 * the first link has been read out, and let go on the next, which holds the second; once the Lens is closed and the roll has passed, Tab reaches both links, where the words now stand (issue #1356's answer: the line
 * it stopped on and the last line it read out rest open, held by their words). Before the rest was held by its words, it was a disc kept in px: it missed the read-out line, and after the Lens closed it sat over other words.
 * Poison `rest-px`: the words' text changed by a character after the release, so the rest cannot find its words again and stays in px where they stood with the Lens open. The Tab assertion goes red.
 */
test('Hot Box, keyboard, desktop: the line the sweep stopped on and the line it read out stay open to Tab after the Lens closes and the post widens', async ({ page }) => {
  /* The sweep crosses the long paragraph line by line at the pace of a hand before it reaches the two lines. */
  test.setTimeout(120_000);
  await open(page, [HOT_BOX], REST_WORDS, DESK);
  const read = wordsBox(page).locator(`a[href="${READ_LINK}"]`);
  await expect(read).toBeVisible();
  const narrow = await area(page).evaluate((el) => el.getBoundingClientRect().width);
  await article(page).locator('.kb-mark[data-kb-card="hot-box"]:not(.kb-ghost-mark)').click();
  const wave = page.getByRole('button', { name: 'Wave the smoke' });
  await expect(wave).toBeVisible();
  expect(await area(page).evaluate((el) => el.getBoundingClientRect().width), 'the Lens narrows the post').toBeLessThan(narrow - 100);
  await page.mouse.move(5, 5);
  await wave.focus();
  await page.keyboard.down('Enter');
  /* Let go the moment the read-out line is announced: the sweep has finished it and is at the start of the next. */
  const spoken = article(page).locator('.dw-hotbox [aria-live="polite"]');
  await expect.poll(() => spoken.textContent(), { message: 'the sweep reads out the line with the first link', timeout: 90_000, intervals: [30] }).toContain('this link');
  await page.keyboard.up('Enter');
  /* The defect: the words' text is a character longer after the release, so the rest's words are not found again and it stays where they stood. Fails at "Tab reaches both links". */
  await plant(page, 'rest-px', () => { document.querySelector('[data-obstacles-post] [data-kb-words-box]')!.appendChild(document.createTextNode('\u200b')); }, undefined);
  await page.keyboard.press('Escape');
  await expect(wave).toHaveCount(0);
  await expect.poll(() => area(page).evaluate((el) => el.getBoundingClientRect().width), { message: 'the post widens back' }).toBeGreaterThan(narrow - 2);
  await page.waitForTimeout(SMOKE.roll + 300);
  const after = await tabThrough(page, 40);
  expect([READ_LINK, STOP_LINK].filter((l) => !after.includes(l)), 'Tab reaches both links once the sweep has been let go and the post has widened').toEqual([]);
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ Whoops! */

/** The line scrubbed (its link is `line-5`), and the lines left inked (`line-8`, `line-9`, `line-2`). */
const SCRUBBED = 5;
const SCRUBBED_LINK = LINE_LINK(SCRUBBED);
const INKED_LINKS = [2, 8, 9].map(LINE_LINK);

/** Whoops! ink over the post, its tip put away, and the line of link 5 scrubbed away with the mouse; the lines two or more away stay inked. */
async function scrubbedLine(page: Page): Promise<void> {
  await open(page, [{ card: 'whoops', id: PLAY.whoops, layer: 1, config: { color: '#19e3ff', seed: 2591 } }], WHOOPS_WORDS, DESK);
  await expect(article(page).locator('canvas.kb-whoops-ink').first()).toBeVisible();
  await expect.poll(() => article(page).locator('a[data-kb-covered]').count(), { message: 'the ink covers the words, links included' }).toBe(9);
  /* The cue stands over the post until it is put away; a stroke that crosses it would be a press on the tip. */
  const tip = article(page).locator('.kb-cue').getByRole('button', { name: 'Close tip' });
  await tip.click({ timeout: 5000 }).catch(() => undefined);
  await expect(article(page).locator('.kb-cue')).toBeHidden();
  await area(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await settled(page, { loops: true });
  const y = await linkLineY(page, SCRUBBED_LINK);
  const box = (await area(page).boundingBox())!;
  /* A pass is a press and a stroke along the line; a press while the field is being rebuilt is the page's, so each pass waits for the build to be back, and the thick of a splat takes some passes (e2e/whoops.spec.ts). */
  for (let pass = 0; pass < 14; pass++) {
    if ((await coveredLinks(page)).length < 9 && !(await coveredLinks(page)).includes(SCRUBBED_LINK)) break;
    await built(page);
    /* The press is in the splat's thick (a press with no ink under it is the page's); the stroke runs out to each side along the line. */
    await page.mouse.move(box.x + box.width * 0.5, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.96, y, { steps: 16 });
    await page.mouse.move(box.x + box.width * 0.04, y, { steps: 32 });
    await page.mouse.up();
    await page.waitForTimeout(150);
  }
}

/** The post's field is built: a picture is held for each live layer in each band near the viewport (e2e/whoops.spec.ts holds the reading of it). */
const built = (page: Page) => expect.poll(() => article(page).locator('.kb-whoops').first().evaluate((el) => {
  const bands = (el.getAttribute('data-kb-bands') ?? '').split(' ').filter(Boolean).length;
  const live = (el.getAttribute('data-kb-layers') ?? '').split(' ').filter((l) => l === 'live').length;
  return bands > 0 && Number(el.getAttribute('data-kb-pictures')) === live * bands;
}), { timeout: 20_000 }).toBe(true);

/** The viewport y of the middle of the line a link is on. */
const linkLineY = (page: Page, href: string) => wordsBox(page).locator(`a[href="${href}"]`).evaluate((el) => { const r = el.getClientRects()[0]!; return r.top + r.height / 2; });

/** The addresses of the post's links that are covered now. */
const coveredLinks = (page: Page) => wordsBox(page).locator('a[data-kb-covered]').evaluateAll((els) => els.map((e) => e.getAttribute('href') ?? ''));

/**
 * Whoops!, a partial scrub: the scrubbed line's link is clickable and reachable by Tab, and the links on inked lines are neither; a selection from the scrubbed line into the inked lines below it, copied, holds only the scrubbed
 * words, and the selection's quote is the same.
 * Poison `copy-all`: the copy listener never stands (the browser's own copy carries the covered words). The clipboard assertion goes red.
 */
test.describe('Whoops! partly scrubbed', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('the scrubbed line\'s link is reached, the inked lines\' are not, and a copy and a quote leave the inked words out', async ({ page }) => {
    /* The defect: the engine's `copy` listener on the words box is never added. It has to be out before the post draws, so it is an init script. */
    if (poisoned('copy-all')) await page.addInitScript(() => {
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: unknown[]) {
        if (type === 'copy' && this instanceof HTMLElement && this.hasAttribute('data-kb-words-box')) return;
        return (add as (...a: unknown[]) => void).call(this, type, ...rest);
      } as typeof add;
    });
    await scrubbedLine(page);
    const opened = await armOpens(page);
    await expect.poll(() => coveredLinks(page), { message: 'the scrubbed line\'s link is no longer covered', timeout: 15_000 }).not.toContain(SCRUBBED_LINK);
    const covered = await coveredLinks(page);
    for (const href of INKED_LINKS) expect(covered, `the link on an inked line (${href}) is still covered`).toContain(href);

    /* Tab: the scrubbed line's link is reached, the inked lines' are not. */
    const seen = await tabThrough(page, 30);
    expect(seen, 'Tab reaches the link on the scrubbed line').toContain(SCRUBBED_LINK);
    for (const href of INKED_LINKS) expect(seen, `Tab never reaches the link on an inked line (${href})`).not.toContain(href);

    /* A click: the link on the scrubbed line opens, the ones under the ink open nothing. */
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const at = async (href: string) => { const r = await wordsBox(page).locator(`a[href="${href}"]`).evaluate((el) => { const q = el.getClientRects()[0]!; return { x: q.left + q.width / 2, y: q.top + q.height / 2 }; }); return r; };
    const clear = await at(SCRUBBED_LINK);
    await page.mouse.click(clear.x, clear.y);
    await expect.poll(opened, { message: 'a click on the scrubbed line\'s link opens it' }).toEqual([SCRUBBED_LINK]);
    const under = await at(INKED_LINKS[1]!);
    await page.mouse.click(under.x, under.y);
    await page.waitForTimeout(600);
    expect(await opened(), 'a click on an inked line\'s link opens nothing').toEqual([SCRUBBED_LINK]);

    /* A selection from the scrubbed line down into the inked lines, copied, and quoted. */
    await wordsBox(page).evaluate((root) => {
      const text = (s: string) => { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) if ((n.textContent ?? '').includes(s)) return n as Text; throw new Error(`no text holds ${s}`); };
      /* From the start of line 5's words down to the clear edge of line 8's, across the covered middles of lines 5 to 7 (a selection that ends in a covered word is no selection of the post, so it ends in clear ones). */
      const from = text('line 5 has some words before'), to = text('line 8 has');
      const range = document.createRange();
      range.setStart(from, 0);
      range.setEnd(to, to.data.indexOf('line 8 has') + 'line 8 has'.length);
      const s = getSelection()!;
      s.removeAllRanges();
      s.addRange(range);
    });
    /* The renderer holds covered words out of a selection (`user-select: none`), so a script's range would never carry them anyway. The case stands for a selection made before the ink landed, which does carry them, by lifting that: the engine's copy is the backstop that has to leave them out. */
    await page.addStyleTag({ content: '[data-kb-covered] { -webkit-user-select: text !important; user-select: text !important; }' });
    /* The offer is judged once the selection has settled (about 150 ms), before the copy. */
    const quote = page.getByRole('button', { name: 'Quote the selected text' });
    await expect(quote).toBeVisible();
    await page.keyboard.press('ControlOrMeta+c');
    /* The copy comes from the page's own `copy` event, a moment after the key. */
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), { message: 'the clipboard holds the copy' }).toContain('link 5');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied, 'the copy holds the scrubbed words').toContain('line 5 has some words before');
    expect(copied, 'and none of the words the ink still covers (the links on the lines below)').not.toMatch(/link [1-46-9]/u);

    await quote.click();
    const said = await page.getByRole('textbox').last().inputValue();
    expect(said, 'the quote holds the scrubbed words').toContain('link 5');
    expect(said, 'and none of the words the ink still covers (the links on the lines below)').not.toMatch(/link [1-46-9]/u);
  });
});

/**
 * A screen reader's view: the post's accessibility tree holds the scrubbed line's words and none of an inked line's (Playwright's `page.accessibility` is gone from this version; the tree is read with `locator.ariaSnapshot()`).
 * Poison `spans-open`: every covered span's `aria-hidden` removed, kept off as the page redraws. The assertion that the inked words are not in the tree goes red.
 */
test('A screen reader\'s view of a partly scrubbed post holds the scrubbed line\'s words and none of the inked lines\'', async ({ page }) => {
  await scrubbedLine(page);
  await expect.poll(() => coveredLinks(page), { message: 'the scrubbed line is no longer covered', timeout: 15_000 }).not.toContain(SCRUBBED_LINK);
  /* The defect: a covered span is no longer hidden from a screen reader. */
  await plant(page, 'spans-open', () => { const strip = () => document.querySelectorAll('[data-kb-covered][aria-hidden]').forEach((e) => e.removeAttribute('aria-hidden')); strip(); new MutationObserver(strip).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-hidden'] }); }, undefined);
  const tree = await wordsBox(page).ariaSnapshot();
  expect(tree, 'the scrubbed line\'s words are in the tree').toContain('link 5');
  /* The splat leaves the edges of its lines clear, so what is read of an inked line is the words in its middle: its link. */
  expect(tree, 'the inked lines\' links are not').not.toMatch(/link [1-46-9]/u);
});

/* ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- A secret emoji */

const CODEWORD_STORY = '/?fixture=boards&story=boards-01-whoops-codeword--inked';
const glyphOf = (page: Page) => page.locator('[data-kb-at-end]', { has: page.locator('.kb-secret-emoji') });

/** Copies the whole of the words box that holds the picture (Ctrl+C on a selection of all of it), with covered words made selectable as a selection made before the ink landed would be, and returns what the clipboard holds. */
async function copyAll(page: Page): Promise<string> {
  const box = page.locator('[data-kb-words-box]', { has: glyphOf(page) }).first();
  await page.evaluate(() => navigator.clipboard.writeText('NOT-YET-COPIED'));
  await page.addStyleTag({ content: '[data-kb-covered] { -webkit-user-select: text !important; user-select: text !important; }' });
  await box.evaluate((root) => { const s = getSelection()!; s.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(root); s.addRange(r); });
  await page.keyboard.press('ControlOrMeta+c');
  /* The copy comes from the page's own `copy` event, a moment after the key. */
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText()), { message: 'the clipboard holds the copy' }).not.toBe('NOT-YET-COPIED');
  return page.evaluate(() => navigator.clipboard.readText());
}

test.describe('A secret emoji under Whoops! ink', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  /**
   * A secret emoji under Whoops! ink (instances/divided-world/ui/whoops/Codeword.board.stories.tsx): the picture is one unit over its codeword, judged by the picture's own box. Its tip stands off the picture (above it on a
   * hover or a tap, and a Chromium range over the unit holds the tip's text boxes), so the case stands the tip, shown, far to the left of the post where no ink is, and makes the engine judge again: the picture stays covered,
   * hidden from a screen reader, and its codeword out of a copy, since the ink is over the picture whatever its tip does.
   * Poison `tip-measured`: the tip's `data-kb-measure="skip"` taken off, kept off as the page redraws, so the unit is measured with its tip's boxes. The assertion that the picture stays covered goes red.
   */
  test('Whoops!: a secret emoji under the ink is judged by its picture, and stays covered wherever its tip stands', async ({ page }) => {
    await page.setViewportSize(DESK);
    await page.goto(CODEWORD_STORY);
    const glyph = glyphOf(page);
    await expect(page.locator('canvas.kb-whoops-ink').first()).toBeVisible({ timeout: 20_000 });
    await expect(glyph, 'the ink covers the picture').toHaveAttribute('data-kb-covered', '', { timeout: 15_000 });
    /* The defect: the tip is measured with the picture. */
    await plant(page, 'tip-measured', () => { const strip = () => document.querySelectorAll('[data-kb-measure="skip"]').forEach((e) => e.removeAttribute('data-kb-measure')); strip(); new MutationObserver(strip).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-kb-measure'] }); }, undefined);
    /* The tip shown (as on a hover or a tap) and stood far off the post, where no ink is: wider than the picture, so a judgment that read its boxes would find the unit open. */
    await page.addStyleTag({ content: '.kb-secret-tip, [data-kb-covered] .kb-secret-tip { display: block !important; clip-path: none !important; width: auto !important; height: auto !important; overflow: visible !important; font-size: 2em !important; translate: -3000px 0 !important; }' });
    /* The engine judges again when the words' text changes (Effects.tsx's observer): a character that draws nothing, at the words' end. */
    await page.locator('[data-kb-words-box]', { has: glyph }).first().evaluate((box) => box.appendChild(document.createTextNode('\u200b')));
    await page.waitForTimeout(800);
    await expect(glyph, 'the picture stays covered after the engine judges again').toHaveAttribute('data-kb-covered', '');
    await expect(glyph, 'and hidden from a screen reader').toHaveAttribute('aria-hidden', 'true');
    expect(await copyAll(page), 'and its codeword is out of a copy of the post').not.toContain(':example:');
  });

  /**
   * The picture is served as a file, as a real instance serves art, and the case holds the file's answer back: until it loads, the picture's box is not the picture's (zero wide), so a unit judged by it would be open under the
   * ink, its alt and its tip read out with the codeword. It is covered and hidden from a screen reader while it waits, and after it loads.
   * Unpoisoned, it is red on the defect itself: a picture that has not loaded judged by its empty box (judge.ts's `unsized` gone) is open before the load.
   */
  test('Whoops!: a secret emoji whose picture is slow to load is covered while it waits and once it has loaded', async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route('**/codeword-face*.svg', async (route) => { await held; await route.continue(); });
    await page.setViewportSize(DESK);
    await page.goto(CODEWORD_STORY);
    const glyph = glyphOf(page);
    const img = glyph.locator('img');
    await expect(page.locator('canvas.kb-whoops-ink').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    expect(await img.evaluate((i: HTMLImageElement) => i.complete), 'the picture has not loaded').toBe(false);
    await expect(glyph, 'the picture that has not loaded is covered').toHaveAttribute('data-kb-covered', '', { timeout: 15_000 });
    await expect(glyph, 'and hidden from a screen reader').toHaveAttribute('aria-hidden', 'true');
    release();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), { message: 'the picture loads' }).toBe(true);
    await page.waitForTimeout(800);
    await expect(glyph, 'the loaded picture is covered').toHaveAttribute('data-kb-covered', '');
    await expect(glyph, 'and hidden from a screen reader').toHaveAttribute('aria-hidden', 'true');
    expect(await copyAll(page), 'and its codeword is out of a copy of the post').not.toContain(':example:');
  });

  /**
   * The same slow picture stood far off the post while it waits, where no ink is: covered until it loads (its box is not yet its own), then open, which only a judgment made when it loads can find, since a picture loading
   * changes no text and need not change the words box's size.
   * Poison `load-unheard`: the words box's capture listeners for `load` and `error` are never added (Effects.tsx's `useJudgedWords`). The assertion that the loaded picture is open goes red.
   */
  test('Whoops!: a slow picture standing clear of the ink is judged again when it loads, and is open', async ({ page }) => {
    /* The defect: the engine never hears a picture load in the words. It has to be out before the post draws, so it is an init script. */
    if (poisoned('load-unheard')) await page.addInitScript(() => {
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: unknown[]) {
        if ((type === 'load' || type === 'error') && this instanceof HTMLElement && this.hasAttribute('data-kb-words-box')) return;
        return (add as (...a: unknown[]) => void).call(this, type, ...rest);
      } as typeof add;
    });
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route('**/codeword-face*.svg', async (route) => { await held; await route.continue(); });
    await page.setViewportSize(DESK);
    await page.goto(CODEWORD_STORY);
    const glyph = glyphOf(page);
    const img = glyph.locator('img');
    await expect(page.locator('canvas.kb-whoops-ink').first()).toBeVisible({ timeout: 20_000 });
    /* The picture stood far to the left of the post, where no ink is, before it loads. */
    await page.addStyleTag({ content: '.kb-secret-emoji img { translate: -3000px 0 !important; }' });
    await page.waitForTimeout(1000);
    expect(await img.evaluate((i: HTMLImageElement) => i.complete), 'the picture has not loaded').toBe(false);
    await expect(glyph, 'the picture that has not loaded is covered, wherever it stands').toHaveAttribute('data-kb-covered', '', { timeout: 15_000 });
    release();
    await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), { message: 'the picture loads' }).toBe(true);
    await expect(glyph, 'the loaded picture, clear of the ink, is open').not.toHaveAttribute('data-kb-covered', /.*/u, { timeout: 5_000 });
    await expect(glyph, 'and read by a screen reader').not.toHaveAttribute('aria-hidden', 'true');
  });
});
