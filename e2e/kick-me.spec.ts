import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';

/**
 * Kick Me's rendered sign in a browser (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 9; design, sections 1 to 5), on the in-memory fake the e2e build serves: a sign taped on a post, a kick that lands, a boo that
 * lands, and where the words stand under it. The painter's arithmetic is Vitest's (instances/divided-world/ui/kick-me/*.test.ts); what is here is what only a browser decides: what is in the pixels of the frame the sign
 * draws, the way e2e/season-two-cards.spec.ts's `wrappingDrawn` reads the present's box.
 *
 * The page holds two posts of the thread, each with its own sign (A, and B as the control). A sign's strip is painted from its play's id alone (its boot prints) and its boos (its splotches), so two fresh signs paint
 * the same pixels in every frame until a print or a splotch is drawn on one of them: a frame of A against the same frame of B is exactly the prints and dirt A has and B has not, which is how a print is read without
 * knowing where it was stamped. `differ` counts the pixels two frames do not share.
 *
 * Each case names the defect that turns it red, its poison, and `KB_POISON=<key>[,<key>]` (or `all`) plants it, as e2e/season-two-cards.spec.ts does: in the page, after the sign is drawn, never by skipping the action.
 * Every key is in `POISON_KEYS`: a key the run is given that is not there fails the run.
 */
const POISON_KEYS = ['kick-rest-print', 'kick-stuck', 'kick-no-print', 'kick-dry', 'kick-under', 'kick-marks', 'kick-slide', 'kick-cut', 'kick-shake'] as const;
const POISONED = new Set((process.env.KB_POISON ?? '').split(',').filter(Boolean));
for (const key of POISONED) if (key !== 'all' && !(POISON_KEYS as readonly string[]).includes(key)) throw new Error(`KB_POISON names "${key}", which is no poison of e2e/kick-me.spec.ts: ${POISON_KEYS.join(', ')}`);
const poisoned = (key: (typeof POISON_KEYS)[number]): boolean => POISONED.has(key) || POISONED.has('all');
test.use({ bypassCSP: true, viewport: { width: 1280, height: 800 } });

const manifest = JSON.parse(fs.readFileSync(new URL('../instances/divided-world/ui/kick-me/art/manifest.json', import.meta.url), 'utf8')) as { sheets: { rest: { frames: number } }; frame: { w: number; h: number }; border: number; signWidth: number; below: number };
/** The rest strip's frames (4: stages 0 to 3), which its size and positions are shares of. */
const REST_FRAMES = manifest.sheets.rest.frames;
const TAG = 'THE-WORDS-UNDER-THE-SIGN';
const WORDS = `${TAG} The physics in the original engine were never the problem, and I will say so again. I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.`;
/** The kicker: a Salty card that lands on any post with no setting, so each cast of it is a kick. */
const KICKER = 'steel-chair';
/** A kicker that draws nothing on the post, so nothing of its own holds the next landing. */
const BARE_KICKER = 'mooch';
/** The boo: a kind in the Gimmick's quadrants. */
const BOO = 'tomato';
/** A frame of one sign differs from the control's by more than this many pixels when a print or splotch is on it, and by none when nothing is. */
const PRINT_PIXELS = 300;
const SPLOTCH_PIXELS = 100;
/** The mud-range pixels of the clean first frame (measured: 4543 on the unprinted rest frame), and how many more a frame may hold before a print is in it (a real print adds about 107, the count is exact across signs and runs, so the slack is small). */
const CLEAN_MUD = 4543;
const MUD_SLACK = 30;

const sign = (page: Page, which: 'a' | 'b') => page.locator('.dw-kick-frame').nth(which === 'a' ? 0 : 1);

/** Seeds a thread with two posts of the demo's player's own, a sign on each, and opens it; returns once both signs are drawn. */
async function open(page: Page) {
  quiet(page);
  await page.goto('/b/general');
  await page.waitForFunction(() => '__kbFake' in globalThis);
  const thread = await page.evaluate(async (words) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { me, characters } = w.__kbDemo;
    /* The fake's clock is the world's own; the sign lasts three days from it, and the page reads its own clock, which is the later: the fake catches up first, or the sign is over as it is drawn. */
    fake.clock.advance(Math.max(0, Date.now() - fake.clock.now()));
    const made = fake.seed.thread('general', characters.hooligan, 'Kick Me', 'The thread the signs are on.');
    const posts = [fake.seed.post(made.thread, characters.hooligan, words), fake.seed.post(made.thread, characters.hooligan, 'A control post, with a sign of its own.')];
    fake.seed.cards(me, { 'kick-me': 2 });
    for (const post of posts) {
      const taped = await fake.useCard('kick-me', characters.hooligan, post, {}, '');
      if (!taped.ok) throw new Error(`the sign was refused: ${taped.error}`);
    }
    (globalThis as unknown as { __kick: unknown }).__kick = { post: posts[0], casters: 0 };
    return made.thread;
  }, WORDS);
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
  await expect(page.locator('.dw-kick-frame')).toHaveCount(2, { timeout: 20_000 });
  for (const which of ['a', 'b'] as const) await expect.poll(() => sign(page, which).evaluate((el) => el.style.backgroundImage.startsWith('url(')), { message: `sign ${which} is drawn from its painted strip`, timeout: 15_000 }).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  /* A card lands on a post the reader has in view, and a kick is counted and played once its card has landed. */
  await page.locator('article[data-kb-seq="2"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
}

const quieted = new WeakSet<Page>();
function quiet(page: Page): void {
  if (quieted.has(page)) return;
  quieted.add(page);
  void page.addInitScript(() => { try { sessionStorage.setItem('kb-demo-preferences', JSON.stringify({ gameSound: 'off' })); } catch { /* not kept */ } });
}

/** A Salty cast by another player on sign A's post, which the sign hands back (a kick); the page is signed in as the demo's player again after. */
async function kick(page: Page, kicker = KICKER): Promise<void> {
  await page.evaluate(async ({ kicker, how }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const { me } = w.__kbDemo;
    const state = (globalThis as unknown as { __kick: { post: string; casters: number; casts?: number; caster?: string; character?: string } }).__kick;
    if (state.caster === undefined) {
      state.caster = fake.seed.account('kick-caster', { seasoned: true });
      state.character = fake.seed.character(state.caster, 'Casty', 'face');
    }
    fake.seed.cards(state.caster, { [kicker]: 1 });
    fake.signInAs(state.caster);
    const answer = await fake.playCard(kicker, state.character!, state.post, how, '');
    fake.signInAs(me);
    if (!answer.ok) throw new Error(`the cast was refused: ${answer.error}`);
    state.casts = (state.casts ?? 0) + 1;
  }, { kicker, how: kicker === BARE_KICKER ? { quadrant: 'excitedPositive' } : {} });
}

/** A boo on sign A's post by a fresh player, after the sign went up. */
async function boo(page: Page, n: number): Promise<void> {
  const poison = poisoned('kick-dry');
  await page.evaluate(async ({ kind, n, poison }) => {
    const w = globalThis as E2eWindow;
    const fake = w.__kbFake;
    const state = (globalThis as unknown as { __kick: { post: string } }).__kick;
    const at = Date.now();
    const { me } = w.__kbDemo;
    const who = fake.seed.account(`booer-${at}-${n}`, { seasoned: true });
    const character = fake.seed.character(who, `Booer ${at} ${n}`, 'face');
    /* The defect (poison `kick-dry`): the boo is answered and never counted, so no tally reaches the page. */
    if (poison) fake.react = (async (post: string) => ({ ok: true, value: { act: post, tally: null } })) as unknown as typeof fake.react;
    /* Through the fake's own `react`, as a player's press is, so the page is told of the new count. */
    fake.signInAs(who);
    const answer = await fake.react(state.post, character, kind);
    fake.signInAs(me);
    if (!answer.ok) throw new Error(`the boo was refused: ${answer.error}`);
  }, { kind: BOO, n, poison });
}

/** Which frame of its strip a sign shows: its position is that frame's share of the strip over (frames - 1), and the strip is `frames` frames wide when at rest. */
const shownFrame = (page: Page, which: 'a' | 'b') => sign(page, which).evaluate((el) => {
  const frames = Number.parseFloat(el.style.backgroundSize) / 100;
  return Math.round((Number.parseFloat(el.style.backgroundPosition) / 100) * (frames - 1));
});
/** The sign has come to rest on this frame of its rest strip (a kick plays its own strip first). */
const restsOn = (page: Page, which: 'a' | 'b', frame: number) => expect.poll(() => sign(page, which).evaluate((el) => { const c = getComputedStyle(el); return { at: c.backgroundPosition, size: c.backgroundSize }; }).then((s) => `${Math.round(Number.parseFloat(s.at) * (REST_FRAMES - 1) / 100)}@${s.size}`), { message: `sign ${which} rests on frame ${frame}`, timeout: 10_000 }).toBe(`${frame}@${REST_FRAMES * 100}% 100%`);

/** How many opaque pixels of sign A's shown frame are in the mud colors' range: r under 90, g/r 0.6 to 0.8, b/r 0.38 to 0.62. */
const mudPixels = (page: Page): Promise<number> => page.evaluate(async () => {
  const el = document.querySelector<HTMLElement>('.dw-kick-frame')!;
  const image = new Image();
  image.src = /url\("?([^"]+)"?\)/u.exec(el.style.backgroundImage)![1]!;
  await image.decode();
  const frames = Number.parseFloat(el.style.backgroundSize) / 100;
  const index = Math.round((Number.parseFloat(el.style.backgroundPosition) / 100) * (frames - 1));
  const w = image.naturalWidth / frames;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext('2d')!;
  g.drawImage(image, -index * w, 0);
  const d = g.getImageData(0, 0, canvas.width, canvas.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) { const r = d[i]!; if (d[i + 3]! > 250 && r < 90 && d[i + 1]! / r > 0.6 && d[i + 1]! / r < 0.8 && d[i + 2]! / r > 0.38 && d[i + 2]! / r < 0.62) n++; }
  return n;
});

/**
 * How many pixels sign `a`'s frame `fa` does not share with sign `b`'s frame `fb` (a channel off by more than 10), and how many of the first are opaque: read from the painted strips' pixels (the strip is an object URL,
 * so what it paints is in the picture and in no attribute).
 */
async function differ(page: Page, fa: number | 'shown', fb: number | 'shown'): Promise<{ readonly differ: number; readonly opaque: number }> {
  return page.evaluate(async ({ fa, fb }) => {
    const frame = async (el: HTMLElement, f: number | 'shown') => {
      const url = /url\("?([^"]+)"?\)/u.exec(el.style.backgroundImage)![1]!;
      const image = new Image();
      image.src = url;
      await image.decode();
      const frames = Number.parseFloat(el.style.backgroundSize) / 100;
      const index = f === 'shown' ? Math.round((Number.parseFloat(el.style.backgroundPosition) / 100) * (frames - 1)) : f;
      const w = image.naturalWidth / frames;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = image.naturalHeight;
      const g = canvas.getContext('2d')!;
      g.drawImage(image, -index * w, 0);
      return g.getImageData(0, 0, canvas.width, canvas.height).data;
    };
    const [a, b] = [...document.querySelectorAll<HTMLElement>('.dw-kick-frame')];
    /* A sign between strips is drawn from its stand-in, which has no frame: nothing to compare yet. */
    if (!a || !b) return { differ: -1, opaque: 0 };
    const da = await frame(a!, fa), db = await frame(b!, fb);
    let differs = 0, opaque = 0;
    for (let i = 0; i < da.length; i += 4) {
      if (da[i + 3]! > 230) opaque++;
      if (Math.max(Math.abs(da[i]! - db[i]!), Math.abs(da[i + 1]! - db[i + 1]!), Math.abs(da[i + 2]! - db[i + 2]!), Math.abs(da[i + 3]! - db[i + 3]!)) > 10) differs++;
    }
    return { differ: differs, opaque };
  }, { fa, fb });
}

/**
 * Poison `kick-rest-print`: a boot print stamped on every fresh sign's frame, A's and the control's (a small dark smudge of a real print's size), so the two still agree; fails at "a fresh sign's frame carries no more mud-dark pixels than the clean cardboard's".
 */
test('Kick Me: a sign is taped on, drawn from its sprite, and a fresh sign shows no print', async ({ page }) => {
  await open(page);
  const a = sign(page, 'a');
  await expect(a).toHaveAttribute('aria-label', /Kick Me sign: 3 of 3 Salty Moves still go back/);
  expect(await shownFrame(page, 'a'), 'a fresh sign shows the first frame of its strip').toBe(0);
  /* The defect: a print on the first frame of every fresh sign (A and the control alike, so they still agree), drawn over the strip. */
  if (poisoned('kick-rest-print')) await page.locator('.dw-kick-frame').evaluateAll(async (els) => { for (const el of els as HTMLElement[]) {
    const image = new Image();
    image.src = /url\("?([^"]+)"?\)/u.exec(el.style.backgroundImage)![1]!;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const g = canvas.getContext('2d')!;
    g.drawImage(image, 0, 0);
    g.fillStyle = '#3b2a1c';
    g.beginPath();
    g.arc(image.naturalWidth / 8, 150, 6, 0, 7); /* about 113 px of mud, a real print's size in this range */
    g.fill();
    el.style.backgroundImage = `url(${canvas.toDataURL()})`;
  } });
  const fresh = await differ(page, 'shown', 'shown');
  expect(fresh.opaque, 'the frame is the painted sign, not an empty picture').toBeGreaterThan(10_000);
  expect(fresh.differ, "a fresh sign's frame has no print: it is the control's, pixel for pixel").toBe(0);
  /* The absolute check, for a print on every sign at once: the pixels in the mud colors' range (a print's #2e2218 to #4a3322; the lettering is redder and falls out of it). The clean frame holds CLEAN_MUD of them,
     measured on the unprinted rest frame (its shading and corrugation are dark brown too), which is deterministic; a print stamped on it adds more than the slack. */
  expect(await mudPixels(page), "a fresh sign's frame carries no more mud-dark pixels than the clean cardboard's").toBeLessThanOrEqual(CLEAN_MUD + MUD_SLACK);
});

/**
 * Poison `kick-stuck`: the sign held on its first frame whatever lands; fails at "a kick crumples the sign: it rests on the next frame". Poison `kick-no-print`: the sign drawn from the control's strip, so no print of
 * its own; fails at "the kicked frame has a print in it".
 */
test('Kick Me: a Salty cast lands, the sign crumples a stage and a boot print is in its frame', async ({ page }) => {
  await open(page);
  expect(await shownFrame(page, 'a')).toBe(0);
  expect((await differ(page, 0, 0)).differ, 'sign A and the control agree before the kick').toBe(0);
  await plantBefore(page);
  await kick(page);
  await restsOn(page, 'a', 1);
  await expect(sign(page, 'a')).toHaveAttribute('aria-label', /2 of 3 Salty Moves/);
  await expect(page.locator('.dw-kick-grit')).toHaveCount(0, { timeout: 5000 });
  if (poisoned('kick-no-print')) await page.evaluate(() => { const [a, b] = [...document.querySelectorAll<HTMLElement>('.dw-kick-frame')]; a!.style.backgroundImage = b!.style.backgroundImage; });
  const first = await differ(page, 1, 1);
  expect(first.differ, 'the kicked frame has a print in it (its frame against the control\'s, which has none)').toBeGreaterThan(PRINT_PIXELS);
  const stayed = await differ(page, 0, 0);
  expect(stayed.differ, 'and the sign\'s first frame is still clean').toBe(0);
});

/** Holds the sign on its first frame before a kick (poison `kick-stuck`), with the sheet's own `!important`: the rules of the page take no inline style of the effect. */
async function plantBefore(page: Page): Promise<void> {
  if (!poisoned('kick-stuck')) return;
  await page.addStyleTag({ content: '.dw-kick-frame { background-position: 0% 0% !important; background-size: 400% 100% !important; }' });
}

/**
 * Poison `kick-dry`: a boo the page is never told of (the fake's `react` answers and counts nothing), so no dirt; fails at "one boo paints a splotch".
 */
test('Kick Me: a boo raises the dirt', async ({ page }) => {
  await open(page);
  expect((await differ(page, 0, 0)).differ, 'nothing is on the sign before a boo').toBe(0);
  await boo(page, 1);
  await expect.poll(async () => (await differ(page, 0, 0)).differ, { message: 'one boo paints a splotch', timeout: 10_000 }).toBeGreaterThan(SPLOTCH_PIXELS);
  const one = (await differ(page, 0, 0)).differ;
  for (let i = 2; i <= 5; i++) await boo(page, i);
  await expect.poll(async () => (await differ(page, 0, 0)).differ, { message: 'a boo is dirt on the sign: four more raise it', timeout: 15_000 }).toBeGreaterThan(one + SPLOTCH_PIXELS);
});

/**
 * Poison `kick-under`: the words lifted 80 px, as if the post's room for the sign were gone, so the first line sits under the sign; fails at "the first line of words is clear of the sign".
 */
test('Kick Me: at stage 3 the post\'s first line of words is not under the sign', async ({ page }) => {
  await open(page);
  for (let k = 1; k <= 3; k++) { await kick(page); await restsOn(page, 'a', k); }
  await expect(sign(page, 'a')).toHaveAttribute('aria-label', /0 of 3 Salty Moves/);
  if (poisoned('kick-under')) await page.addStyleTag({ content: '.dw-kick > :not(.dw-kick-layer) { position: relative; top: -80px; }' });
  await page.evaluate(() => document.fonts.ready);
  const box = await page.evaluate((tag) => {
    const frame = document.querySelector<HTMLElement>('.dw-kick-frame')!;
    const area = frame.closest('article')!.querySelector<HTMLElement>('.kb-act-main[data-kb-content-area]')!;
    const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    let line: DOMRect | null = null;
    for (let n = walker.nextNode(); n && !line; n = walker.nextNode()) {
      const at = (n.textContent ?? '').indexOf(tag);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(n, at);
      range.setEnd(n, at + tag.length);
      line = range.getBoundingClientRect();
    }
    const f = frame.getBoundingClientRect();
    return { frame: { top: f.top, width: f.width }, line: line ? { top: line.top } : null };
  }, TAG);
  expect(box.line, 'the first line of the post is found').not.toBeNull();
  /* The lowest the sign reaches: the frame's border row, plus `below` of the sign's width, at the frame's scale (the frame is 432 px wide for a 320 px sign). */
  const scale = box.frame.width / manifest.frame.w;
  const reaches = box.frame.top + (manifest.border + manifest.below * manifest.signWidth) * scale;
  expect(box.line!.top, 'the first line of words is clear of the sign (px below its lowest edge)').toBeGreaterThanOrEqual(reaches - 1);
});

/** Kinds that fold no row and cover nothing, so each is one more mark in the post's date row and leaves the sign as it is. */
const QUIET = ['hype-up', 'heat-magnet', 'this', 'sweet-heat', 'thick-skin'] as const;
/** Casts the first `n` of QUIET on sign A's post, live, by a character of the demo. */
const mark = (page: Page, from: number, to: number) => page.evaluate((kinds) => {
  const w = globalThis as E2eWindow;
  const { post } = (globalThis as unknown as { __kick: { post: string } }).__kick;
  for (const kind of kinds) w.__kbFake.seed.card(w.__kbDemo.characters.spritey, post, kind, { live: true, message: '' });
}, QUIET.slice(from, to));

/** Where the first sign of `area` stands beside the marks of `row`, in px: from its tape's right end to the leftmost mark, and from the area's left edge to its tape's left end. The tape's ends are the frame's columns 28 and 403 of 432. */
const stands = (page: Page, area: string, row: string) => page.evaluate(({ area, row }) => {
  const box = document.querySelector(area)!.getBoundingClientRect();
  const frame = document.querySelector(`${area} .dw-kick-frame`)!.getBoundingClientRect();
  const lefts = [...document.querySelectorAll(`${row} .kb-mark, ${row} .kb-mark-plus`)].map((m) => m.getBoundingClientRect().left);
  const px = frame.width / 432;
  return { marks: lefts.length, clear: Math.min(...lefts) - (frame.left + 403 * px), inside: frame.left + 28 * px - box.left };
}, { area, row });

/**
 * Motion is reduced, so a card that lands is drawn at once. Poison `kick-marks`: the sign told of one mark's room however many there are, as it was before #2549; fails at "the sign is clear of". Poison `kick-slide`:
 * the frame takes the marks' reach as it is and never the one a kick holds (Effect.tsx sets it on the frame; Effect.test.tsx says when); fails at "a reach held on the frame is where the sign stands".
 */
test('Kick Me: the sign stands clear of the post\'s marks, however many, wide and on a phone, with the Lens open and in an ORIGIN box', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  if (poisoned('kick-slide')) await page.addStyleTag({ content: '.dw-kick-frame { --dw-kick-reach: inherit !important; }' });
  if (poisoned('kick-marks')) await page.addStyleTag({ content: '.dw-kick-layer { --dw-kick-reach: 64px !important; }' });
  const POST = 'article[data-kb-seq="2"]';
  const clear = async (what: string, marks: number, area = `${POST} .kb-act-main`, row = `${POST} header.kb-act-meta`) => {
    await expect.poll(async () => (await stands(page, area, row)).marks, { message: `${what}: its marks are drawn` }).toBe(marks);
    await expect.poll(async () => (await stands(page, area, row)).clear, { message: `the sign is clear of ${what}` }).toBeGreaterThan(0);
    expect((await stands(page, area, row)).inside, `the sign is inside the area's left edge with ${what}`).toBeGreaterThanOrEqual(-0.5);
  };
  const [wide, phone] = [{ width: 1280, height: 800 }, { width: 390, height: 844 }];
  await clear('one mark', 1);
  await page.setViewportSize(phone);
  await clear('one mark on a phone', 1);
  /* A card lands on a post the reader has in view, so the post is brought there. */
  await page.locator(POST).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await mark(page, 0, 2);
  await clear('three kinds on a phone', 3);
  await page.setViewportSize(wide);
  await clear('three marks', 3);
  const held = await page.locator(`${POST} .dw-kick-frame`).evaluate((el: HTMLElement) => {
    const before = el.getBoundingClientRect().left;
    el.style.setProperty('--dw-kick-reach', '400px');
    const after = el.getBoundingClientRect().left;
    el.style.removeProperty('--dw-kick-reach');
    return before - after;
  });
  expect(held, 'a reach held on the frame is where the sign stands').toBeGreaterThan(50);
  await page.locator(POST).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await mark(page, 2, 5);
  await clear('four marks and "+2"', 5);
  await page.locator(`${POST} .kb-mark`).first().click();
  await expect(page.locator(`${POST} .kb-mark`).first()).toHaveAttribute('aria-expanded', 'true');
  await clear('five with the Lens open beside the thread', 5);
  const spun = await page.evaluate(async () => {
    const w = globalThis as E2eWindow;
    const { post } = (globalThis as unknown as { __kick: { post: string } }).__kick;
    const made = await w.__kbFake.spin(post, w.__kbDemo.characters.hooligan, 'Spun off', 'Taking this elsewhere.');
    if (!made.ok) throw new Error(`the spin was refused: ${made.error}`);
    return made.value.thread.id;
  });
  await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, spun);
  await expect(page.locator('.kb-origin-area .dw-kick-frame')).toHaveCount(1, { timeout: 15_000 });
  await clear('five on an ORIGIN box', 5, '.kb-origin-area', '.kb-origin-head');
  await page.setViewportSize(phone);
  await clear('three on an ORIGIN box on a phone', 3, '.kb-origin-area', '.kb-origin-head');
});

/** Writes down what sign A shows at every change of the page, so a slow machine that paints few frames misses none: each kick's frames, whether any was drawn while a landing was on the post and how often the sign was drawn afresh. */
const watchKicks = (page: Page) => page.evaluate((rest) => {
  const seen = { kicks: [] as number[][], under: 0, rests: [] as number[], signs: 0 };
  (globalThis as unknown as { __seen: typeof seen }).__seen = seen;
  let el: Element | null = null, playing = false;
  const look = (): void => {
    const sign = document.querySelector<HTMLElement>('.dw-kick-frame');
    if (sign) {
      if (sign !== el) { el = sign; seen.signs++; }
      const frames = Math.round(Number.parseFloat(sign.style.backgroundSize) / 100);
      const at = Math.round((Number.parseFloat(sign.style.backgroundPosition) / 100) * (frames - 1));
      if (frames !== rest) {
        if (!playing) seen.kicks.push([]);
        playing = true;
        const kick = seen.kicks.at(-1)!;
        if (kick.at(-1) !== at) kick.push(at);
        if (document.querySelector('.kb-landing-layer, .kb-landing-flood')) seen.under++;
      } else { playing = false; if (seen.rests.at(-1) !== at) seen.rests.push(at); }
    }
  };
  look();
  new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
}, REST_FRAMES);
const seenKicks = (page: Page) => page.evaluate(() => (globalThis as unknown as { __seen: { kicks: number[][]; under: number; rests: number[]; signs: number } }).__seen);

/** The marks' reach as told just after the landing's shake, and what it is then. */
interface ShakeReach { told: number; rest: number }

/**
 * The kicker's effect wraps the post, so the sign is drawn afresh as it lands (#2514, K2 and K3). Poison `kick-cut`: motion reduced as the kick comes, which goes straight to the crumpled sign as a cut kick did; fails at
 * "each kick is seen". Poison `kick-shake`: nothing is told as an animation ends, so the reach measured inside the landing's shake stays; fails at "the reach told is right once the shake
 * is over". The first landing's shake is held 5px off its place until the reach has been read there, then let go, in every run, so the reach is always read wrong first; a later measure puts it right anyway, so
 * the end alone would not show the poison (engine/ui/cards/Landing.test.tsx holds it with no such measure).
 */
for (const [name, viewport] of [['wide', { width: 1280, height: 800 }], ['on a phone', { width: 390, height: 844 }]] as const) {
  test(`Kick Me: two kicks each play to their end, after the landing and never under it, ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      const animate = Element.prototype.animate;
      let held = false;
      Element.prototype.animate = function (frames, options) {
        const run = animate.call(this, frames, options);
        if (held || !(this instanceof HTMLElement) || !Array.isArray(frames) || !frames.every((f) => 'translate' in f)) return run;
        held = true;
        const told = (): string => this.style.getPropertyValue('--kb-marks-reach');
        const before = told(), { delay = 0, duration } = options as { delay?: number; duration: number };
        run.pause();
        run.currentTime = delay + duration / 4; // the shake's second frame, its furthest left
        const wait = (): void => {
          if (told() === before) { requestAnimationFrame(wait); return; }
          run.finish();
          /* Two frames on, what the end of the shake set off has been done. */
          requestAnimationFrame(() => requestAnimationFrame(() => {
            const box = this.getBoundingClientRect(), marks = this.closest('[data-kb-post-row]')!.querySelector('header.kb-act-meta .kb-marks')!;
            (globalThis as unknown as { __reach: ShakeReach }).__reach = { told: Number.parseFloat(told()), rest: box.left + this.clientLeft + this.clientWidth - marks.getBoundingClientRect().left };
          }));
        };
        wait();
        return run;
      };
    });
    if (poisoned('kick-shake')) await page.addInitScript(() => { Object.defineProperty(Animation.prototype, 'onfinish', { set() { /* nothing is told */ } }); });
    await open(page);
    await watchKicks(page);
    if (poisoned('kick-cut')) await page.emulateMedia({ reducedMotion: 'reduce' });
    await kick(page);
    await kick(page);
    await expect.poll(async () => (await seenKicks(page)).rests.at(-1), { message: 'the sign comes to rest twice kicked', timeout: 20_000 }).toBe(2);
    const seen = await seenKicks(page);
    expect(seen.kicks.length, `each kick is seen (${JSON.stringify(seen)})`).toBe(2);
    expect(seen.under, 'no frame of a kick is drawn under a landing').toBe(0);
    expect(seen.rests, 'the sign rests between the kicks on the stage it reached').toEqual([0, 1, 2]);
    expect(seen.signs, 'the sign was drawn afresh meanwhile, which is what this is about').toBeGreaterThan(1);
    const reach = await page.evaluate(() => (globalThis as unknown as { __reach: ShakeReach }).__reach);
    /* It is told rounded up to the px, and the card's own effect may move the area a little as it is read. */
    expect(Math.abs(reach.told - reach.rest), `the reach told is right once the shake is over (told ${reach.told}, at rest ${reach.rest})`).toBeLessThan(2);
  });
}

/** The second kicker's landing draws the sign afresh, so it waits for the first kick (`holdLandings`). Poison, in the source: Effect.tsx's sign never holds; fails at "each kick is seen". */
test('Kick Me: a kick close on another waits until the first has played', async ({ page }) => {
  await open(page);
  await watchKicks(page);
  await kick(page, BARE_KICKER);
  await kick(page);
  await expect.poll(async () => (await seenKicks(page)).rests.at(-1), { message: 'the sign comes to rest twice kicked', timeout: 20_000 }).toBe(2);
  const seen = await seenKicks(page);
  expect(seen.kicks.length, `each kick is seen (${JSON.stringify(seen)})`).toBe(2);
  expect(seen.rests, 'the sign rests between the kicks on the stage it reached').toEqual([0, 1, 2]);
  expect(seen.under, 'no frame of a kick is drawn under a landing').toBe(0);
  expect(seen.signs, 'the second landing drew the sign afresh, which is what this is about').toBeGreaterThan(1);
});

/** A press on the post ends a landing at once, and the next would start with it. Poison, in the source: Effect.tsx's sign holds only once the count has grown; fails at "each kick is seen". */
test('Kick Me: a landing skipped by a press still leaves its kick to be seen before the next lands', async ({ page }) => {
  await open(page);
  await watchKicks(page);
  await page.evaluate(() => {
    const row = document.querySelector('.dw-kick-frame')!.closest('[data-kb-post-row]')!;
    const w = globalThis as unknown as { __kick: { casts?: number }; __skipped?: boolean };
    /* Once both casts are in and the first is in the air, and two frames more for the page to take the second. */
    const look = (): void => {
      if (w.__kick.casts !== 2 || !document.querySelector('.kb-landing-layer')) { requestAnimationFrame(look); return; }
      requestAnimationFrame(() => requestAnimationFrame(() => {
        w.__skipped = document.querySelector('.kb-landing-layer') !== null;
        row.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      }));
    };
    look();
  });
  await Promise.all([kick(page, BARE_KICKER), kick(page)]);
  await expect.poll(async () => (await seenKicks(page)).rests.at(-1), { message: 'the sign comes to rest twice kicked', timeout: 20_000 }).toBe(2);
  expect(await page.evaluate(() => (globalThis as unknown as { __skipped?: boolean }).__skipped), 'the first landing was skipped').toBe(true);
  const seen = await seenKicks(page);
  expect(seen.kicks.length, `each kick is seen (${JSON.stringify(seen)})`).toBe(2);
  expect(seen.rests, 'the sign rests between the kicks on the stage it reached').toEqual([0, 1, 2]);
});
