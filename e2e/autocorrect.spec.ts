import { expect, test, type Page } from '@playwright/test';
import type { E2eWindow } from './glass-screens.ts';
import { settled, settledPost } from './settled.ts';
import { throttle } from './throttle.ts';

/**
 * Autocorrect's masking tape in a real browser, which jsdom cannot lay out (docs/plans/2026-11-11-autocorrect-tape-plan.md, Task 10),
 * on its stories ("Boards/11 Autocorrect", instances/divided-world/ui/autocorrect/Autocorrect.board.stories.tsx):
 *  - a strip peeled by a held key takes at least the pick and, past the corner the pick takes at once, the rest of its width at the pace,
 *    and the post's words do not move by a pixel (docs/plans/2026-12-13-autocorrect-true-edge-design.md, section 3);
 *  - three short drags of a reader's, on a phone, lift a stack of three off the words under it;
 *  - a strip the author peeled before this load takes its words' own width: no room after them, and its residue stands on the words;
 *  - a strip short enough to fit a line stays on one line at every phone width from 320 to 430px (docs/plans/2026-11-27-autocorrect-whole-strip-design.md),
 *    on the front door's post (`door`) and on `one`: a strip at a line's end moves to the next line whole, never cut in two.
 */
const STORY = (name: string) => `/?fixture=boards&story=boards-11-autocorrect--${name}`;
/* The card's settings as the Effect defaults them (Effect.tsx DEFAULTS; autocorrect.pace, pickMs). */
const PACE = 90;
const PICK_MS = 1000;

const open = async (page: Page, name: string, size: { width: number; height: number }, ready = '[data-kb-ac-piece]') => {
  await page.setViewportSize(size);
  await page.goto(STORY(name));
  await page.waitForSelector(ready);
  /* The pieces are measured once the fonts are in. */
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  /* The effect says it is settling (EffectProps.settling) until each of its pieces has had its first look at the view, so what is read next is the laid tape. */
  await settledPost(page, page.locator(ready).first());
};

/** Every word of the post's own text (not the anchors', the room's or the tape's), with its box, by the Range over it. */
const wordBoxes = (page: Page) => page.evaluate(() => {
  const post = document.querySelector('[data-kb-ac-anchor]')!.closest('article')!;
  const root = post.querySelector('[data-kb-ac-seg]')!.parentElement!;
  const out: string[] = [];
  /* From the post's own corner, so a scroll the focus caused moves nothing. */
  const o = post.getBoundingClientRect();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement!;
    if (el.closest('.kb-visually-hidden, .dw-ac-tape, .dw-ac-room, [data-kb-report]')) continue;
    const text = n.textContent ?? '';
    for (const m of text.matchAll(/\S+/g)) {
      const r = document.createRange();
      r.setStart(n, m.index!);
      r.setEnd(n, m.index! + m[0].length);
      for (const b of r.getClientRects()) out.push(`${m[0]} ${(b.x - o.x).toFixed(1)} ${(b.y - o.y).toFixed(1)} ${b.width.toFixed(1)} ${b.height.toFixed(1)}`);
    }
  }
  return out;
});

const pieces = (page: Page) => page.locator('[data-kb-ac-piece]').count();

test.beforeEach(({ page }) => throttle(page));

test('a strip peeled by the keyboard (Shift with Enter) takes the pick, its corner, and the rest of its width at the pace, and no word of the post moves', async ({ page }) => {
  await open(page, 'one-author', { width: 1440, height: 1120 });
  const before = await wordBoxes(page);
  expect(before.length).toBeGreaterThan(10);
  const count = await pieces(page);
  const box = (await page.locator('[data-kb-ac-piece]').first().boundingBox())!;
  const width = box.width;
  /* The most a finished pick takes at once (fold.ts `pickTake`): the end's first jag point, at most a few px, and the fold's crease. */
  const corner = 4 + (box.height * 1.24) / Math.SQRT2;
  await page.locator('[data-kb-ac-anchor]').first().focus();
  const start = Date.now();
  /* Shift with Enter is the author's peel; Enter alone only lifts it. */
  await page.keyboard.down('Shift');
  await page.keyboard.down('Enter');
  await expect.poll(() => pieces(page), { timeout: PICK_MS + (width / PACE) * 1000 + 3000, intervals: [20] }).toBe(count - 1);
  const took = Date.now() - start;
  await page.keyboard.up('Enter');
  await page.keyboard.up('Shift');
  expect(took).toBeGreaterThanOrEqual(PICK_MS + (Math.max(0, width - corner) / PACE) * 1000 - 50);
  /* A half second of slack at the top: a peel that took twice as long is a hand that lagged, not the pace. */
  expect(took).toBeLessThan(PICK_MS + (width / PACE) * 1000 + 1500);
  await page.waitForTimeout(600);
  expect(await wordBoxes(page)).toEqual(before);
});

test('a reader\'s three short drags lift a stack of three off the words under it at 390px', async ({ page }) => {
  await open(page, 'stack-phone', { width: 390, height: 844 });
  const keys = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-piece][data-kb-ac-line="0"]')].map((p) => p.dataset.kbAcPiece!).filter((k) => k.endsWith(':0')));
  expect(keys).toHaveLength(3);
  /* The three plays' first strips lie one over another on "Big cats are"; the last played is the top. */
  const top = page.locator(`[data-kb-ac-piece="${keys[2]}"][data-kb-ac-line="0"]`);
  await top.scrollIntoViewIfNeeded();
  const lifted = () => page.evaluate((ks) => ks.map((k) => {
    const body = document.querySelector<HTMLElement>(`[data-kb-ac-piece="${k}"][data-kb-ac-line="0"] .dw-ac-body`)!;
    /* Lifted whole: the mask is clear of the piece's width, with no opaque stop left. */
    return /linear-gradient\(90deg, transparent 0px, transparent [\d.]+px\)/.test(body.style.cssText);
  }), keys);
  expect(await lifted()).toEqual([false, false, false]);
  const SHORT = 120;
  for (let i = 0; i < 3; i++) {
    const b = (await top.locator('.dw-ac-hit').first().boundingBox())!;
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + 4, y);
    await page.mouse.down();
    for (let s = 1; s <= 10; s++) { await page.mouse.move(b.x + 4 + (s * SHORT) / 10, y); await page.waitForTimeout(16); }
    await page.mouse.up();
    /* Let go inside the peek's stay (peekStayMs), so the next press picks it up where it is. */
    await page.waitForTimeout(60);
    expect(SHORT).toBeLessThan(390 / 3);
  }
  expect(await lifted()).toEqual([true, true, true]);
});

test('after a reload, a peeled strip takes its words\' own width, and its residue stands on them', async ({ page }) => {
  const size = { width: 1440, height: 1120 };
  /* A visit with the strip still stuck: the room after its words is there, and the words that follow stand after it. */
  await open(page, 'wider-author', size);
  expect(await page.locator('[data-kb-ac-room]').count()).toBeGreaterThan(0);
  /* The box of a phrase of the post's own text, and where the text after it begins, by a Range over each. */
  const after = (p: Page) => p.evaluate(() => {
    const post = document.querySelector('[data-kb-ac-anchor], [data-kb-ac-seg]')!.closest('article')!;
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(post, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (!n.parentElement!.closest('.kb-visually-hidden, .dw-ac-tape, .dw-ac-room, [data-kb-report]')) nodes.push(n as Text);
    const all = nodes.map((n) => n.data).join('');
    const at = (phrase: string) => {
      const from = all.indexOf(phrase);
      let seen = 0;
      const r = document.createRange();
      nodes.forEach((n) => {
        if (from >= seen && from < seen + n.length) r.setStart(n, from - seen);
        if (from + phrase.length > seen && from + phrase.length <= seen + n.length) r.setEnd(n, from + phrase.length - seen);
        seen += n.length;
      });
      return r.getBoundingClientRect();
    };
    const words = at('the boss fight is fine'), next = at('Music');
    return { left: words.left, right: words.right, next: next.left, rooms: post.querySelectorAll('[data-kb-ac-room]').length };
  });
  const stuck = await after(page);
  expect(stuck.next - stuck.right).toBeGreaterThan(100);

  await open(page, 'reloaded-light', size, 'canvas.dw-ac-residue');
  const peeled = await after(page);
  expect(peeled.rooms).toBe(0);
  /* Only a space's width between the words and what follows them (where it was the replacement's room). */
  expect(peeled.next - peeled.right).toBeLessThan(20);
  expect(peeled.right - peeled.left).toBeCloseTo(stuck.right - stuck.left, 0);
  /* The residue is drawn, and only over the words' own box. */
  await page.locator('canvas.dw-ac-residue').scrollIntoViewIfNeeded();
  const film = async () => page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('canvas.dw-ac-residue');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const k = c.width / r.width;
    let lo = Infinity, hi = -Infinity;
    for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (d[(y * c.width + x) * 4 + 3]! > 0) { lo = Math.min(lo, x); hi = Math.max(hi, x); }
    return hi < lo ? { none: true } : { left: r.left + lo / k, right: r.left + (hi + 1) / k };
  });
  /* Drawn when it comes near the viewport, so it is waited for. */
  await expect.poll(async () => 'left' in ((await film()) ?? {}), { timeout: 5000 }).toBe(true);
  const f = (await film()) as { left: number; right: number };
  expect(f.left).toBeGreaterThanOrEqual(peeled.left - 3);
  expect(f.right).toBeLessThanOrEqual(peeled.right + 3);
});

/* A piece of tape never passes its line's box: every piece lies inside its post body's content box, on a phone and on a desktop. */
for (const [width, height] of [[390, 844], [1440, 1120]] as const) {
  for (const story of ['stack', 'across', 'wider', 'one']) {
    test(`no piece of tape passes its post body's content box (${story}, ${width}px)`, async ({ page }) => {
      await open(page, `${story}-${width === 390 ? 'phone' : 'light'}`, { width, height });
      const over = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')].flatMap((p) => {
        const host = p.closest<HTMLElement>('.dw-ac')!;
        const cs = getComputedStyle(host);
        const right = host.clientWidth - Number.parseFloat(cs.paddingRight);
        const left = Number.parseFloat(cs.paddingLeft);
        /* The piece's own box, untilted: its offset in the tape layer and its width. */
        const at = p.offsetLeft, end = p.offsetLeft + p.offsetWidth;
        return at < left - 0.5 || end > right + 0.5 ? [`${p.dataset.kbAcPiece} line ${p.dataset.kbAcLine}: ${at.toFixed(1)}..${end.toFixed(1)} outside ${left.toFixed(1)}..${right.toFixed(1)}`] : [];
      }));
      expect(over).toEqual([]);
    });

    /* Ink never leaves its tape: every marker box lies inside its own piece, onto no word of the post. */
    test(`every marker lies inside its piece (${story}, ${width}px)`, async ({ page }) => {
      await open(page, `${story}-${width === 390 ? 'phone' : 'light'}`, { width, height });
      const out = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.dw-ac-ink')].flatMap((ink) => {
        const p = ink.closest<HTMLElement>('[data-kb-ac-piece]')!;
        const a = ink.getBoundingClientRect(), b = p.getBoundingClientRect();
        return a.left < b.left - 1 || a.right > b.right + 1 ? [`${p.dataset.kbAcPiece} line ${p.dataset.kbAcLine} "${ink.textContent}": ink ${a.left.toFixed(1)}..${a.right.toFixed(1)} piece ${b.left.toFixed(1)}..${b.right.toFixed(1)}`] : [];
      }));
      expect(out).toEqual([]);
    });
  }
}

test('the author on a play inside its hold lifts the tape under a held key and nothing is peeled', async ({ page }) => {
  await open(page, 'one-author-held', { width: 1440, height: 1120 });
  const before = await pieces(page);
  const anchor = page.locator('button[data-kb-ac-anchor]').first();
  await expect(anchor).toHaveAttribute('aria-label', /Stuck on for/u);
  await anchor.focus();
  await page.keyboard.down('Enter');
  await page.waitForTimeout(PICK_MS + 2500);
  await page.keyboard.up('Enter');
  await page.waitForTimeout(500);
  expect(await pieces(page)).toBe(before);
});

/*
 * A peek near the window's right edge never widens the page (the owner's report, 2026-11-22): on `wider` at a phone's width, the
 * second strip peeked from its left end folds its flap back past the strip's right end and past the window's. The flap is cut by the
 * window's edge, and the page, the layout viewport and the HUD keep the window's width.
 */
test.describe('a peek at the window\'s right edge', () => {
  test.use({ isMobile: true, hasTouch: true });

  test('does not widen the page or the HUD', async ({ page }) => {
    await open(page, 'wider-phone', { width: 390, height: 844 });
    const hit = page.locator('.dw-ac-hit').nth(1);
    await hit.scrollIntoViewIfNeeded();
    const b = (await hit.boundingBox())!;
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + 4, y);
    await page.mouse.down();
    for (let s = 1; s <= 10; s++) { await page.mouse.move(b.x + 4 + s * 30, y); await page.waitForTimeout(16); }
    const flap = (await page.locator('.dw-ac-flap').boundingBox())!;
    /* The case is the one reported: the flap runs past the window. */
    expect(flap.x + flap.width).toBeGreaterThan(390);
    const seen = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      inner: window.innerWidth,
      hud: document.querySelector('.kb-hud')!.getBoundingClientRect().width,
    }));
    await page.mouse.up();
    expect(seen).toEqual({ overflow: 0, inner: 390, hud: 390 });
  });
});

/*
 * A strip that fits a line stays whole (docs/plans/2026-11-27-autocorrect-whole-strip-plan.md, Task 1): at every phone width, each strip is
 * drawn on exactly one line. The line is laid once the pieces' lines stop changing, so the sweep sets a width, waits for that, and reads.
 */
for (const story of ['door-phone', 'one-phone']) {
  test(`a short strip at a line's end moves to the next line whole, at every phone width (${story})`, async ({ page }) => {
    await open(page, story, { width: 320, height: 844 });
    const lines = () => page.evaluate(() => {
      const by: Record<string, string[]> = {};
      for (const p of document.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')) (by[p.dataset.kbAcPiece!] ??= []).push(p.dataset.kbAcLine!);
      return JSON.stringify(by);
    });
    const broken: string[] = [];
    for (let width = 320; width <= 430; width += 2) {
      await page.setViewportSize({ width, height: 844 });
      /* Two frames, so the resize has reached the effect's observer and the first read is of this width's layout. */
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
      /* Settled: the effect says so once the pieces of this width's layout have each had their first look at the view. */
      await settledPost(page, page.locator('[data-kb-ac-piece]').first());
      const last = await lines();
      const by = JSON.parse(last) as Record<string, string[]>;
      expect(Object.keys(by).length).toBeGreaterThan(0);
      for (const [key, ls] of Object.entries(by)) if (new Set(ls).size !== 1) broken.push(`${width}px: strip ${key} on lines ${[...new Set(ls)].join(', ')}`);
    }
    expect(broken).toEqual([]);
  });
}

/*
 * A fold over the post, shut and reopened (#2435). The row has no size while it is shut, so the tape is measured as it opens, and the row is then turned nearly edge on: boxes read as they are drawn there are a sliver
 * high, and no box changes size when the swing ends, so nothing measured them again. In the app, on a post with the card and Below the Fold over it, under the site's own content security policy
 * (Playwright's default; no case of this file bypasses it).
 */
test.describe('under a fold', () => {
  const SAID = 'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings. The physics in the original engine were never the problem, and I will say so again. Stop asking for slopes, and leave the default settings alone.';
  interface PieceBox { readonly key: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
  const post = (page: Page) => page.locator('article', { has: page.locator('.dw-ac') }).last();
  const bar = (page: Page) => post(page).locator('.kb-fold-toggle');

  const openPost = async (page: Page, { fold, width }: { readonly fold: boolean; readonly width: number }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/b/general');
    await page.waitForFunction(() => '__kbFake' in globalThis);
    const thread = await page.evaluate(({ words, folded }) => {
      const { __kbFake: fake, __kbDemo: { characters } } = globalThis as E2eWindow;
      const made = fake.seed.thread('general', characters.spritey, 'Taped', 'The thread the tape is in.');
      const on = fake.seed.post(made.thread, characters.spritey, words);
      const caster = fake.seed.character(fake.seed.account('tape-caster', { seasoned: true }), 'Casty', 'face');
      const cards = [{ card: 'autocorrect', config: { phrase: 'the default settings', replacement: 'the good stuff' } }, ...(folded ? [{ card: 'below-the-fold', config: {} }] : [])];
      cards.forEach(({ card, config }, i) => fake.seed.card(caster, on, card, { layer: i + 1, live: true, config, message: 'Taped', id: `00000000-0000-4000-8000-000000000c0${i + 1}` }));
      return made.thread;
    }, { words: SAID, folded: fold });
    await page.evaluate((t) => { history.pushState(null, '', `/t/${t}`); window.dispatchEvent(new PopStateEvent('popstate')); }, thread);
    await expect(post(page)).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
  };

  /** Each piece of the tape from the corner of the words it is laid over, in px. */
  const laidOut = async (page: Page): Promise<PieceBox[]> => {
    await settled(page, { loops: true });
    return page.evaluate(() => {
      const host = document.querySelector('.dw-ac')!, o = host.getBoundingClientRect();
      return [...host.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')].map((p) => { const r = p.getBoundingClientRect(); return { key: `${p.dataset.kbAcPiece}:${p.dataset.kbAcLine}`, x: r.x - o.x, y: r.y - o.y, w: r.width, h: r.height }; });
    });
  };

  const expectSame = (now: readonly PieceBox[], landed: readonly PieceBox[], when: string) => {
    expect(now.map((p) => p.key), `${when}: every piece is drawn`).toEqual(landed.map((p) => p.key));
    now.forEach((p, i) => { for (const side of ['x', 'y', 'w', 'h'] as const) expect(Math.abs(p[side] - landed[i]![side]), `${when}: ${side} of piece ${p.key} is ${p[side].toFixed(1)}, and it landed at ${landed[i]![side].toFixed(1)}`).toBeLessThanOrEqual(1); });
  };

  for (const { name, width } of [{ name: 'the look changed while it was shut', width: 1280 }, { name: 'the look and the window\'s width changed while it was shut', width: 1000 }]) {
    test(`the strips stand over their words, at the size they landed at, once a fold is shut and reopened, ${name} (#2435)`, async ({ page }) => {
      /* Where the tape lies at each width with no fold on the post. */
      await openPost(page, { fold: false, width });
      const after = await laidOut(page);
      expect(after.length).toBeGreaterThanOrEqual(2);
      await openPost(page, { fold: false, width: 1280 });
      const landed = await laidOut(page);

      await openPost(page, { fold: true, width: 1280 });
      await bar(page).click();
      expectSame(await laidOut(page), landed, 'opened');
      await bar(page).click();
      await expect(post(page).locator('[data-kb-post-row]').first()).toBeHidden();
      await page.emulateMedia({ colorScheme: 'light' });
      await page.setViewportSize({ width, height: 800 });
      await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

      /* Every frame of the swing: how many pieces there are, and the least height any is laid at (its own px, which a turn does not change). */
      await page.evaluate(() => {
        const seen: { pieces: number; height: number }[] = [];
        (globalThis as { __swing?: typeof seen }).__swing = seen;
        const look = () => {
          if (!document.querySelector('[data-kb-fold-perspective]') && seen.length > 0) return;
          if (document.querySelector('[data-kb-fold-perspective]')) { const ps = [...document.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')]; seen.push({ pieces: ps.length, height: Math.min(...ps.map((p) => p.offsetHeight)) }); }
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
      });
      await bar(page).click();
      expectSame(await laidOut(page), after, 'reopened');
      const rest = await page.evaluate(() => Math.min(...[...document.querySelectorAll<HTMLElement>('[data-kb-ac-piece]')].map((p) => p.offsetHeight)));
      const swing = await page.evaluate(() => (globalThis as { __swing?: { pieces: number; height: number }[] }).__swing!);
      expect(swing.length, 'the row swung open').toBeGreaterThan(0);
      expect(Math.min(...swing.map((f) => f.pieces)), 'no frame of the swing shows the words with no tape on them').toBeGreaterThan(0);
      expect(Math.min(...swing.map((f) => f.height)), 'and no strip is a sliver in any').toBeGreaterThanOrEqual(rest - 1);
    });
  }
});
