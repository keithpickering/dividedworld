import { expect, test, type Page } from '@playwright/test';

/**
 * Bands and strips float (docs/plans/2026-12-18-floating-bands-plan.md, Task 2). A glass piece set in the board (an event band,
 * `.kb-event-window`, or a move's end strip, `.kb-move-strip`) trails the page's scroll on one spring, up to 12px, and is home again
 * within a couple of seconds. It is read in a browser at 1440 × 900 through two stories: the page of three bands (`boards-30-event-band--three-bands`,
 * five bands in all, which a debut, a reveal and a Turn make) and a move that was met, with its end strip (`boards-31-move-band--met`).
 *
 * A piece's offset is the y of its computed `translate` (0 for `none`). The page's own preferences clear the root's marks as it loads, so the test sets
 * the feel on the root itself once the page has loaded: `data-kb-motion="full"` (and `data-kb-motion-feel="snappy"` for Snappy), or `data-kb-motion="reduce"`
 * for Off. The body is given room to scroll. Before a case measures, the page is scrolled to a place where two bands are framed and let to rest, and every
 * band wholly inside the viewport has finished its entrance (a band below the fold waits for a scroll to it, and a band that is only partly framed may keep
 * waiting, so neither is waited for). Frames are read inside the page, one sample for each animation frame, so no case hangs on when a Node call lands.
 *
 * A frame's sample is read as the frame starts. The driver writes a piece's offset later in the frame, so what a frame drew is read by the next frame's sample.
 * The two "within 100ms" cases judge by what the frames in the window drew (`drawnAfterScroll`): a later frame's arrival is the machine's pace, not the
 * piece's (amendment 01, issues #1986 and #2173).
 *
 * Cases that guard what holds today (nothing floats at rest, with the feel off, or after a jump) are marked [holds]; the rest fail on the base, where nothing floats.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 } });

const STORY = (id: string) => `/?fixture=boards&story=${id}`;
const BANDS = 'boards-30-event-band--three-bands';
const MET = 'boards-31-move-band--met';
const PIECES = '.kb-event-window, .kb-move-strip';

type Feel = 'smooth' | 'snappy' | 'off';

/** One animation frame's reading of every piece (in document order), taken inside the page. */
interface Frame {
  readonly t: number;
  readonly y: number;
  readonly offset: readonly number[];
  readonly inline: readonly string[];
  readonly floating: readonly boolean[];
  /** The piece's box is wholly or partly in the viewport. */
  readonly seen: readonly boolean[];
  /** The piece's box is over a viewport's height outside the viewport (its nearest edge from the viewport's). */
  readonly far: readonly boolean[];
}

/** Sets the feel on the root, where the app has put none. Off is the root's reduce mark. */
function setFeel(page: Page, feel: Feel): Promise<void> {
  return page.evaluate((f) => {
    const root = document.documentElement;
    root.setAttribute('data-kb-motion', f === 'off' ? 'reduce' : 'full');
    if (f === 'snappy') root.setAttribute('data-kb-motion-feel', 'snappy');
    else root.removeAttribute('data-kb-motion-feel');
  }, feel);
}

/** Frames of the page's own clock: resolves after `n` animation frames. */
const frames = (page: Page, n: number) => page.evaluate((k) => new Promise<void>((done) => { let i = 0; const f = () => (++i >= k ? done() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);

/** No piece carries an inline translate or the floating mark. */
const quiet = (page: Page) => page.evaluate((sel) => [...document.querySelectorAll<HTMLElement>(sel)].every((e) => e.style.translate === '' && !e.hasAttribute('data-kb-floating')), PIECES);

/** The scroll position `y`, reached by a script, and the page let to rest: no mark on any piece for a few frames running. */
async function scrollTo(page: Page, y: number): Promise<void> {
  await page.evaluate((to) => window.scrollTo(0, to), y);
  await page.waitForFunction((to) => Math.abs(window.scrollY - to) < 1, y, { timeout: 5000 });
  await frames(page, 3);
  await page.waitForFunction((sel) => new Promise<boolean>((done) => {
    let calm = 0;
    const f = () => {
      const quietNow = [...document.querySelectorAll<HTMLElement>(sel)].every((e) => e.style.translate === '' && !e.hasAttribute('data-kb-floating'));
      calm = quietNow ? calm + 1 : 0;
      if (calm >= 5) done(true); else requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  }), PIECES, { timeout: 15_000 });
}

/** Every band wholly inside the viewport has finished its entrance: none is playing or waiting. */
const entrancesDone = (page: Page) => page.waitForFunction(() => ![...document.querySelectorAll('.kb-event-window')].some((e) => {
  const r = e.getBoundingClientRect();
  return r.top >= 0 && r.bottom <= innerHeight && ['play', 'waiting'].includes(e.getAttribute('data-kb-phase') ?? '');
}), null, { timeout: 30_000 });

/**
 * Opens a story with the feel set, padding under the body for room to scroll, and scrolled to `at` (where two bands, or the strip, are framed),
 * every band in view at rest. The page is left at rest at `at`.
 */
async function open(page: Page, story: string, feel: Feel, at: number): Promise<void> {
  await page.goto(STORY(story));
  await page.waitForSelector(PIECES, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.addStyleTag({ content: 'body { padding-bottom: 1500px; }' });
  await setFeel(page, feel);
  await scrollTo(page, at);
  await entrancesDone(page);
  await setFeel(page, feel);
  await page.mouse.move(720, 450);
}

/** Where the page rests for each story: the page of bands at 850 frames the second and third bands whole; the met move's strip is framed at 200. */
const AT = { [BANDS]: 850, [MET]: 200 } as const;

/**
 * Starts reading every frame inside the page into `window.__frames`. `stop` ends it and returns what was read.
 */
async function record(page: Page): Promise<void> {
  await page.evaluate((sel) => {
    const w = window as unknown as { __frames: unknown[]; __recording: boolean };
    w.__frames = [];
    w.__recording = true;
    const read = (e: HTMLElement) => {
      const tr = getComputedStyle(e).translate;
      const parts = tr === 'none' ? [] : tr.split(' ');
      return parts.length > 1 ? parseFloat(parts[1]!) : 0;
    };
    const tick = (t: number) => {
      if (!w.__recording) return;
      const els = [...document.querySelectorAll<HTMLElement>(sel)];
      const rects = els.map((e) => e.getBoundingClientRect());
      w.__frames.push({
        t,
        y: window.scrollY,
        offset: els.map(read),
        inline: els.map((e) => e.style.translate),
        floating: els.map((e) => e.hasAttribute('data-kb-floating')),
        seen: rects.map((r) => r.bottom > 0 && r.top < innerHeight),
        /* The box as laid out (the translate takes at most a few px off these distances, far inside what is asked). */
        far: rects.map((r) => r.top - innerHeight > innerHeight || -r.bottom > innerHeight),
      });
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, PIECES);
}
async function stop(page: Page): Promise<Frame[]> {
  return page.evaluate(() => {
    const w = window as unknown as { __frames: unknown[]; __recording: boolean };
    w.__recording = false;
    return w.__frames;
  }) as Promise<Frame[]>;
}

/** Records frames for `ms` while `act` is done, from just before it. */
async function during(page: Page, ms: number, act: () => Promise<void>): Promise<Frame[]> {
  await record(page);
  await frames(page, 2);
  await act();
  await page.waitForTimeout(ms);
  return stop(page);
}

const wheel = (page: Page, dy: number) => () => page.mouse.wheel(0, dy);

/** The frames from the first one the page's scroll had moved in, to `ms` after it. */
function afterScroll(fs: readonly Frame[], ms: number): Frame[] {
  const y0 = fs[0]!.y;
  const first = fs.findIndex((f) => f.y !== y0);
  if (first < 0) return [];
  return fs.filter((f, i) => i >= first && f.t - fs[first]!.t <= ms);
}

/**
 * What each frame drew, from the first one the page's scroll had moved in, to `ms` after it. A sample is read as its frame starts, before the driver's
 * write in that frame, so what a frame drew is the next frame's sample: for the frames `afterScroll` gives, these are the samples one frame on.
 * The window is judged by the drawing frame's time; when the frame after it came is not asked. Empty when no frame followed the scroll's first.
 */
function drawnAfterScroll(fs: readonly Frame[], ms: number): Frame[] {
  const y0 = fs[0]!.y;
  const first = fs.findIndex((f) => f.y !== y0);
  if (first < 0) return [];
  return fs.filter((_, i) => i > first && fs[i - 1]!.t - fs[first]!.t <= ms);
}

/** The index (in document order) of the first piece of a kind seen in the viewport when the page rests at `at`. */
async function pieceIn(page: Page, kind: '.kb-event-window' | '.kb-move-strip'): Promise<number> {
  return page.evaluate(([sel, k]) => {
    const els = [...document.querySelectorAll(sel!)];
    return els.findIndex((e) => e.matches(k!) && e.getBoundingClientRect().bottom > 0 && e.getBoundingClientRect().top < innerHeight);
  }, [PIECES, kind] as const);
}

const size = (xs: readonly number[]) => Math.max(...xs.map(Math.abs), 0);
/** The number of times a series changes sign, ignoring its zeros. */
function signChanges(xs: readonly number[]): number {
  let n = 0;
  let last = 0;
  for (const x of xs) {
    const s = Math.sign(x);
    if (s === 0) continue;
    if (last !== 0 && s !== last) n++;
    last = s;
  }
  return n;
}

const STORIES = [
  { story: BANDS, kind: '.kb-event-window' as const, what: 'a band' },
  { story: MET, kind: '.kb-move-strip' as const, what: 'a move\'s end strip' },
];

test('[holds] at rest, before any scroll, no piece has an inline translate or the floating mark', async ({ page }) => {
  await open(page, BANDS, 'smooth', 850);
  expect(await quiet(page)).toBe(true);
  await scrollTo(page, 0);
  await entrancesDone(page);
  expect(await quiet(page)).toBe(true);
});

for (const { story, kind, what } of STORIES) {
  test.describe(`Smooth, ${what} (${story})`, () => {
    test('a wheel of 60px down: within 100ms its offset is in (0, 12] and it carries data-kb-floating', async ({ page }) => {
      await open(page, story, 'smooth', AT[story as keyof typeof AT]);
      const i = await pieceIn(page, kind);
      expect(i, 'a piece of the kind is in view').toBeGreaterThanOrEqual(0);
      const fs = await during(page, 400, wheel(page, 60));
      const soon = drawnAfterScroll(fs, 100);
      expect(soon.length, 'frames drawn after the page began to scroll').toBeGreaterThan(0);
      expect(soon.some((f) => f.offset[i]! > 0 && f.offset[i]! <= 12 && f.floating[i]), `offsets ${soon.map((f) => f.offset[i]!.toFixed(2)).join(', ')}`).toBe(true);
    });

    test('a wheel of 60px up: within 100ms its offset is in [-12, 0)', async ({ page }) => {
      await open(page, story, 'smooth', AT[story as keyof typeof AT]);
      const i = await pieceIn(page, kind);
      expect(i).toBeGreaterThanOrEqual(0);
      const fs = await during(page, 400, wheel(page, -60));
      const soon = drawnAfterScroll(fs, 100);
      expect(soon.length, 'frames drawn after the page began to scroll').toBeGreaterThan(0);
      expect(soon.some((f) => f.offset[i]! < 0 && f.offset[i]! >= -12 && f.floating[i]), `offsets ${soon.map((f) => f.offset[i]!.toFixed(2)).join(', ')}`).toBe(true);
    });

    test('the offset over the next frames is never more than 12 in size, and changes sign at least once', async ({ page }) => {
      await open(page, story, 'smooth', AT[story as keyof typeof AT]);
      const i = await pieceIn(page, kind);
      expect(i).toBeGreaterThanOrEqual(0);
      const fs = await during(page, 2500, wheel(page, 60));
      const series = fs.map((f) => f.offset[i]!);
      expect(size(series), 'the largest offset').toBeLessThanOrEqual(12 + 1e-6);
      expect(size(series), 'it moved at all').toBeGreaterThan(0.5);
      expect(signChanges(series), 'sign changes (the swing past home)').toBeGreaterThanOrEqual(1);
    });

    test('after the wheel, within 2500ms the offset is 0, the inline translate is empty and no element carries data-kb-floating', async ({ page }) => {
      await open(page, story, 'smooth', AT[story as keyof typeof AT]);
      const i = await pieceIn(page, kind);
      expect(i).toBeGreaterThanOrEqual(0);
      const fs = await during(page, 2500, wheel(page, 60));
      expect(fs.some((f) => f.floating[i]), 'it floated at all').toBe(true);
      expect(await quiet(page)).toBe(true);
      expect((await page.locator(PIECES).nth(i).evaluate((e) => getComputedStyle(e).translate)), 'computed translate').toBe('none');
      expect(await page.locator('[data-kb-floating]').count(), 'elements marked floating').toBe(0);
    });
  });
}

test('Snappy, a wheel of 60px down: it floats, and is at rest within 1500ms', async ({ page }) => {
  await open(page, BANDS, 'snappy', AT[BANDS]);
  const i = await pieceIn(page, '.kb-event-window');
  expect(i).toBeGreaterThanOrEqual(0);
  const fs = await during(page, 1500, wheel(page, 60));
  expect(fs.some((f) => f.floating[i] && f.offset[i]! > 0), 'it floated').toBe(true);
  expect(await quiet(page)).toBe(true);
  expect(await page.locator('[data-kb-floating]').count()).toBe(0);
});

test('every piece in view has the same offset during the float, to 0.01px (one spring for the page)', async ({ page }) => {
  await open(page, BANDS, 'smooth', AT[BANDS]);
  const fs = await during(page, 2500, wheel(page, 60));
  const mid = fs.filter((f) => f.seen.filter(Boolean).length >= 2);
  expect(mid.length, 'frames with two pieces in view').toBeGreaterThan(0);
  expect(mid.some((f) => size(f.offset.filter((_, k) => f.seen[k])) > 0.5), 'they moved').toBe(true);
  for (const f of mid) {
    const shown = f.offset.filter((_, k) => f.seen[k]);
    expect(Math.max(...shown) - Math.min(...shown), `offsets ${shown.map((x) => x.toFixed(3)).join(', ')} at ${f.t.toFixed(0)}`).toBeLessThanOrEqual(0.01);
  }
});

test('a piece more than a viewport\'s height outside the view has no inline translate during a float', async ({ page }) => {
  await open(page, BANDS, 'smooth', AT[BANDS]);
  const fs = await during(page, 1500, wheel(page, 60));
  expect(fs.some((f) => f.floating.some(Boolean)), 'a piece floated').toBe(true);
  expect(fs.some((f) => f.far.some(Boolean)), 'a piece is that far from the view').toBe(true);
  for (const f of fs) f.far.forEach((far, k) => { if (far) expect(f.inline[k], `piece ${k} at ${f.t.toFixed(0)}`).toBe(''); });
});

test('[holds] Off, a wheel of 60px down: over the next 600ms no piece has an inline translate or the floating mark', async ({ page }) => {
  await open(page, BANDS, 'off', AT[BANDS]);
  const fs = await during(page, 600, wheel(page, 60));
  expect(afterScroll(fs, 600).length, 'the page scrolled').toBeGreaterThan(0);
  expect(fs.length, 'frames read').toBeGreaterThan(10);
  for (const f of fs) {
    expect(f.inline.every((s) => s === ''), `inline translates at ${f.t.toFixed(0)}: ${f.inline.join('|')}`).toBe(true);
    expect(f.floating.some(Boolean), `a floating mark at ${f.t.toFixed(0)}`).toBe(false);
  }
});

test('[holds] a jump (scrollTo by innerHeight + 50): over the next 400ms no piece has an inline translate', async ({ page }) => {
  await open(page, BANDS, 'smooth', AT[BANDS]);
  const fs = await during(page, 400, () => page.evaluate(() => window.scrollTo(0, window.scrollY + window.innerHeight + 50)));
  expect(fs[fs.length - 1]!.y - fs[0]!.y, 'the page jumped').toBeGreaterThanOrEqual(900);
  expect(fs.length, 'frames read').toBeGreaterThan(5);
  for (const f of fs) expect(f.inline.every((s) => s === ''), `inline translates at ${f.t.toFixed(0)}: ${f.inline.join('|')}`).toBe(true);
});

test('lifted: a piece marked floating and moved 12px down is over the post it drifts across', async ({ page }) => {
  await page.goto(STORY(BANDS));
  await page.waitForSelector(PIECES, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await setFeel(page, 'off');
  await page.waitForFunction(() => document.querySelector('.kb-event-window')?.getAttribute('data-kb-phase') === 'rest', null, { timeout: 15_000 });
  await frames(page, 3);
  /* The first band is the debut's, its own row in the thread, with a post directly below it. */
  const hit = await page.evaluate(() => {
    const band = document.querySelector<HTMLElement>('.kb-event-window')!;
    band.setAttribute('data-kb-floating', '');
    band.style.translate = '0 12px';
    const r = band.getBoundingClientRect();
    const at = document.elementFromPoint(r.left + r.width / 2, r.bottom - 4);
    return { atBand: at !== null && (at === band || band.contains(at)), bottom: r.bottom, inView: r.bottom - 4 < innerHeight, hit: at ? `${at.tagName}.${at.className}` : null };
  });
  expect(hit.inView, 'the probe point is in the viewport').toBe(true);
  expect(hit.atBand, `what is at the point: ${hit.hit}`).toBe(true);
});

test('entrances untouched: a band\'s entrance replayed while floating plays to rest', async ({ page }) => {
  await open(page, BANDS, 'smooth', AT[BANDS]);
  const i = await page.evaluate(() => [...document.querySelectorAll('.kb-event-window')].findIndex((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
  expect(i, 'a band wholly in view').toBeGreaterThanOrEqual(0);
  await page.mouse.wheel(0, 60);
  /* The float is under way: the click is the page's own, so it does not wait on the band being steady. */
  await page.waitForFunction((k) => document.querySelectorAll('.kb-event-window')[k]?.hasAttribute('data-kb-floating'), i, { timeout: 2000 });
  await page.evaluate((k) => {
    const w = window as unknown as { __phases: string[] };
    const band = document.querySelectorAll<HTMLElement>('.kb-event-window')[k]!;
    w.__phases = [];
    new MutationObserver(() => w.__phases.push(band.getAttribute('data-kb-phase') ?? '')).observe(band, { attributes: true, attributeFilter: ['data-kb-phase'] });
    [...band.querySelectorAll('button')].find((b) => b.textContent === 'Replay')!.click();
  }, i);
  await page.waitForFunction((k) => {
    const w = window as unknown as { __phases: string[] };
    return w.__phases.includes('play') && document.querySelectorAll('.kb-event-window')[k]?.getAttribute('data-kb-phase') === 'rest';
  }, i, { timeout: 30_000 });
});
