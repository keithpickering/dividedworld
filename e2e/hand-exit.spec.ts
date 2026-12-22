import { expect, test, type Page } from '@playwright/test';

/**
 * The hand's deal and gather on the wide layout (engine/ui/frame/Hud.tsx; hand-arc design, section 2, "It deals from the hand button"): opening deals the
 * cards from the hand button's center to their slots, and closing gathers them back toward it, the first card dealt gathered last. The drawer stays shown
 * until the last card is in, then hides. Under reduced motion the cards are in their slots on the first frame after the press.
 */
test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 } });

const BUTTON = /^Hand, \d+ postcards?/;

async function openThread(page: Page, feel: 'smooth' | 'off') {
  await page.goto('/b/general');
  await page.getByRole('link', { name: 'Who keeps reacting with a thumbs up?', exact: true }).click();
  if (feel === 'smooth') await page.evaluate(() => { document.documentElement.setAttribute('data-kb-motion', 'full'); document.documentElement.setAttribute('data-kb-motion-feel', 'smooth'); });
}

/** Samples the center of the first card, and of the hand button, on each frame for `frames` frames, from the press that follows. */
async function sample(page: Page, press: () => Promise<void>, frames: number) {
  await page.evaluate((n) => {
    const out: { x: number; y: number; b: { x: number; y: number } }[] = [];
    (globalThis as unknown as { __s: typeof out }).__s = out;
    const tick = () => {
      const li = document.querySelector('li.kb-hand-card')?.getBoundingClientRect();
      const bt = Array.from(document.querySelectorAll('button')).find((e) => /^Hand, \d+ postcard/.test(e.getAttribute('aria-label') ?? ''))!.getBoundingClientRect();
      if (li && li.width > 0) out.push({ x: li.left + li.width / 2, y: li.top + li.height / 2, b: { x: bt.left + bt.width / 2, y: bt.top + bt.height / 2 } });
      if (out.length < n) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, frames);
  await press();
  await page.waitForTimeout(1500);
  return page.evaluate(() => (globalThis as unknown as { __s: { x: number; y: number; b: { x: number; y: number } }[] }).__s);
}

type Sample = { x: number; y: number; b: { x: number; y: number } };

/**
 * The first card's whole path through the play the press that follows starts, its deal or its gather, a frame's time (1000 / 60 ms) apart from the
 * play's start to its end. The play is a Web Animation on the card's `li` (glass/play.ts; Motion's `animate` builds it as `new Animation(...)`) that lasts
 * a few hundred milliseconds, so frames sampled as they come see only what a loaded machine happens to draw: a runner that drew one or two frames in that
 * time never saw the card leave the button or come back (#1508). So the play is caught as it is made and, in the same turn of the page's event loop
 * (a microtask after Motion has started it), sought through from its start to its end: each sample is the card where the play puts it at that time,
 * whatever a frame costs, and no frame is drawn while it is sought. Then its start time is put back, and it plays on as it would have.
 */
async function path(page: Page, press: () => Promise<void>): Promise<Sample[]> {
  await page.evaluate(() => {
    const w = window as unknown as { __kbPath?: Sample[] | string; Animation: typeof Animation };
    delete w.__kbPath;
    const Made = w.Animation;
    const at = (li: Element) => {
      const button = Array.from(document.querySelectorAll('button')).find((e) => /^Hand, \d+ postcard/.test(e.getAttribute('aria-label') ?? ''))!;
      const r = li.getBoundingClientRect(), bt = button.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, b: { x: bt.left + bt.width / 2, y: bt.top + bt.height / 2 } };
    };
    w.Animation = class Caught extends Made {
      constructor(effect?: AnimationEffect | null, timeline?: AnimationTimeline | null) {
        super(effect, timeline);
        const li = (effect as KeyframeEffect | null)?.target;
        if (!li || li !== document.querySelector('li.kb-hand-card') || !(effect as KeyframeEffect).getKeyframes().some((k) => 'transform' in k)) return;
        w.Animation = Made;
        queueMicrotask(() => {
          if (this.startTime === null) { w.__kbPath = 'the play was not started in the turn it was made'; return; }
          const start = this.startTime;
          const end = Number(this.effect!.getComputedTiming().endTime);
          const out: Sample[] = [];
          for (let t = 0; ; t = Math.min(end, t + 1000 / 60)) {
            this.currentTime = t;
            out.push(at(li));
            if (t >= end) break;
          }
          this.startTime = start;
          w.__kbPath = out;
        });
      }
    };
  });
  await press();
  const out = await (await page.waitForFunction(() => (window as unknown as { __kbPath?: unknown }).__kbPath)).jsonValue();
  if (typeof out === 'string') throw new Error(out);
  return out as Sample[];
}

const dist = (p: Sample) => Math.hypot(p.x - p.b.x, p.y - p.b.y);

test.describe('under Smooth', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('opening deals the first card from the hand button to its slot, and closing gathers it back and hides the drawer', async ({ page }) => {
    await openThread(page, 'smooth');
    const button = page.getByRole('button', { name: BUTTON });
    const hand = page.getByRole('dialog', { name: 'Your hand' });
    const opening = await path(page, () => button.click());
    const first = opening[0]!, rest = opening.at(-1)!;
    /* The card starts near the button (its scale is 0.6, so the center is where it begins) and ends far from it, in its slot. */
    expect(dist(first)).toBeLessThan(80);
    expect(dist(rest)).toBeGreaterThan(120);
    const mid = opening.slice(1, -1).some((p) => dist(p) > dist(first) + 20 && dist(p) < dist(rest) - 20);
    expect(mid).toBe(true);
    await expect(hand).toBeVisible();
    /* The deal has landed before the gather starts from the slot. */
    await expect(hand).not.toHaveAttribute('data-kb-dealing');
    const closing = await path(page, () => button.click());
    const from = closing[0]!;
    expect(dist(from)).toBeGreaterThan(120);
    /* It moves back toward the button while the drawer is still shown. */
    expect(closing.some((p) => dist(p) < dist(from) - 40)).toBe(true);
    await expect(hand).toBeHidden();
  });

  /*
   * Every card's gather is its own play, staggered so the first card dealt is the last in, and the drawer stays shown until that last one lands. A card
   * that is in before the last stays gathered, at the button and unseen: it is never given back to its slot's stylesheet while the drawer is shown,
   * whose eased transform would fly it back to its slot, at full opacity, and then the drawer would hide it there (#1870). So the gathers are caught as
   * they are made, and the first to end plays on while the others are paused before any has played a frame, which holds the drawer shown for as long as the test looks, and the card that is
   * in is sampled on each of the frames that follow: it moves no further from the button than where its gather left it, and it is not drawn.
   */
  test('a card whose gather is in stays gathered, unseen at the button, until the last card is in', async ({ page }) => {
    await openThread(page, 'smooth');
    const button = page.getByRole('button', { name: BUTTON });
    const hand = page.getByRole('dialog', { name: 'Your hand' });
    await button.click();
    await expect(hand).toBeVisible();
    await expect(hand).not.toHaveAttribute('data-kb-dealing');
    await page.evaluate(() => {
      type Run = { li: Element; a: Animation };
      const w = window as unknown as { __kbGathers?: Promise<{ first: Run; held: Run[] } | string>; Animation: typeof Animation };
      const Made = w.Animation;
      const runs: Run[] = [];
      w.__kbGathers = new Promise((resolve) => {
        w.Animation = class Caught extends Made {
          constructor(effect?: AnimationEffect | null, timeline?: AnimationTimeline | null) {
            super(effect, timeline);
            const li = (effect as KeyframeEffect | null)?.target;
            if (!(li instanceof Element) || !li.matches('li.kb-hand-card') || !(effect as KeyframeEffect).getKeyframes().some((k) => 'transform' in k)) return;
            runs.push({ li, a: this });
            /* Motion makes a card's play and starts it in the same turn; each is paused a microtask later, before it has played a frame. */
            queueMicrotask(() => {
              this.pause();
              if (runs.length < document.querySelectorAll('li.kb-hand-card').length) return;
              w.Animation = Made;
              /* Motion waits out each card's stagger before it makes its play (each one's own timing has no delay), so the one made first is the one whose stagger was shortest, the first to end, and the last card dealt; the others stay paused. */
              const [first, ...held] = runs;
              first!.a.play();
              resolve(held.length > 0 ? { first: first!, held } : 'one card was caught: there is no other to wait on');
            });
          }
        };
      });
    });
    await button.click();
    const seen = await page.evaluate(async () => {
      const w = window as unknown as { __kbGathers: Promise<{ first: { li: Element; a: Animation }; held: { a: Animation }[] } | string> };
      const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
      const caught = await w.__kbGathers;
      if (typeof caught === 'string') return caught;
      const { first, held } = caught;
      /* The gather is in when its whole play is over, as the hand judges it (Hud.tsx): it then gives the card its stylesheet's `transition` back. The caught animation is the card's move alone. Its fade is stepped by
       * Motion a frame at a time, and an animation's end is heard before the frame's callbacks run, so a look at the move's end could come before the fade's last step (#2141). */
      await first.a.finished;
      while ((first.li as HTMLElement).style.transition !== '') await frame();
      const bt = Array.from(document.querySelectorAll('button')).find((e) => /^Hand, \d+ postcard/.test(e.getAttribute('aria-label') ?? ''))!.getBoundingClientRect();
      const out: { far: number; shown: boolean }[] = [];
      for (let i = 0; i < 30; i++) {
        const r = first.li.getBoundingClientRect();
        const s = getComputedStyle(first.li);
        out.push({ far: Math.round(Math.hypot(r.left + r.width / 2 - (bt.left + bt.width / 2), r.top + r.height / 2 - (bt.top + bt.height / 2))), shown: s.visibility !== 'hidden' && Number(s.opacity) > 0 && r.width > 0 });
        await frame();
      }
      for (const r of held) r.a.play();
      return out;
    });
    if (typeof seen === 'string') throw new Error(seen);
    const landed = seen[0]!.far;
    expect(seen.map((s) => s.far).filter((far) => far > landed + 2), 'frames on which the gathered card moved away from the button').toEqual([]);
    expect(seen.filter((s) => s.shown).length, 'frames on which the gathered card was drawn while the drawer waited').toBe(0);
    await expect(hand).toBeHidden();
  });
});

test.describe('under reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the cards are in their slots on the first frame after the press', async ({ page }) => {
    await openThread(page, 'off');
    const button = page.getByRole('button', { name: BUTTON });
    const frames = await sample(page, () => button.click(), 3);
    expect(frames.length).toBeGreaterThan(0);
    for (const f of frames) expect(dist(f)).toBeGreaterThan(120);
  });
});
