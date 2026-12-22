import type { Locator, Page } from '@playwright/test';
import { LOADING_MARK } from '../engine/ui/cards/settling.ts';
import { STORY_BUSY, STORY_FAILED, STORY_LIFT } from '../engine/ui/story-moves.ts';

/**
 * Waits until a board story's scripted moves have all run (engine/ui/story-moves.ts): the story route and the story mark the root
 * `data-kb-story-busy` while a press, a scroll or a seed is still to come, and between the seed and the press nothing animates, so
 * `settled` alone can pass before the dialog the story opens has begun to enter. A page that is not a story never has the mark. A story
 * that could not draw marks the root failed instead, and the wait throws its error. A story whose page lifts what it shows once the reader is quiet (Stick Around's takeover)
 * marks the lift apart (`data-kb-story-lift`, engine/ui/story-moves.ts), and the wait includes it unless the caller says `lift: false`: a test that holds the lift off by
 * scrolling on, as the reader does, waits for the drawing alone.
 */
export async function storyMovesDone(page: Page, { lift = true }: { readonly lift?: boolean } = {}): Promise<void> {
  await page.waitForFunction(([busy, failed, lifting, waitForLift]) => document.documentElement.hasAttribute(failed!) || (!document.documentElement.hasAttribute(busy!) && !(waitForLift && document.documentElement.hasAttribute(lifting!))), [STORY_BUSY, STORY_FAILED, STORY_LIFT, lift] as const, { timeout: 30_000 });
  /* A story that could not draw says so (web/src/StoryRoute.tsx): the read fails on its error now, not on a timeout later. */
  const failed = await page.evaluate((attr) => document.documentElement.getAttribute(attr), STORY_FAILED);
  if (failed !== null) throw new Error(`the board story could not draw: ${failed}`);
}

/**
 * Waits until every smoke on the page has all its layers (`data-kb-drawn`, Smoke.tsx). The haze is a set of baked images (engine/ui/glass/field.ts), fetched and
 * decoded off the thread that paints, so it arrives after the page does, and until it has the layers are not mounted and the images are being fetched: a test with a
 * window of its own (a 300ms load, a frame's wait, a request count, a layer's id) starts after it.
 */
export async function smokeDrawn(page: Page): Promise<void> {
  await page.waitForFunction(() => [...document.querySelectorAll('.kb-smoke-layers')].every((el) => el.hasAttribute('data-kb-drawn')), null, { timeout: 30_000 });
}

/**
 * Waits until the page has at least one `css` and no post is still waiting for a card's code (`data-kb-loading`, engine/ui/cards/settling.ts). Each post waits for its effect's code
 * behind a boundary of its own, and the boundaries do not all draw at once, so on a busy machine the second post's effect can be on the page some hundred ms before the first's: a spec that scrolled to the first host it found was then reading another, off screen,
 * which never drew.
 */
export async function effectsLoaded(page: Page, css: string): Promise<void> {
  await page.waitForFunction(([want, loading]) => document.querySelector(want!) !== null && document.querySelector(`[${loading!}]`) === null, [css, LOADING_MARK] as const, { timeout: 30_000 });
}

/**
 * Waits for the page's entrances to settle, and its smoke to be drawn, before a measurement reads it (glass polish plan, Task 14): a glass screen's parts
 * each arrive on their own beat for about 1.8 seconds on Smooth (engine/ui/glass/enter.ts, the glass entrances plan), as Web Animations on parts that are clipped or transparent
 * until their beat, an overlay by its mask, and a measurement taken mid-way reads a text at the opacity and place it has not yet reached, or hits what lies behind a clipped part.
 * Motion animates through the Web Animations API where it can and on requestAnimationFrame where it cannot, so the wait asks for both:
 * no running animation (`document.getAnimations()`), nothing held for its exit (`[data-kb-exiting]`), no inline opacity between
 * 0 and 1 and no inline blur on a rendered element (what the rAF path leaves while it runs; a hidden element, as the desktop hand drawer is in the phone layout, keeps its exit's style and shows nothing), no post whose effect, or whose unfold, still says it is moving its layout or words (`[data-kb-settling]` on its content area, set through `EffectProps.settling`, engine/ui/cards/settling.ts, and by the fold's own motion), and then two settled frames.
 * The settling mark exists only once an effect has mounted and said busy, so a caller must have the post's effect attached (its element on the page) before it calls this; called earlier, there is no mark yet and the wait does not see the effect.
 * A page with a decoration that loops for as long as it is up (Stick Around's armed ring) never has no running animation: it passes `{ loops: true }`,
 * and an animation that repeats forever is not waited on, since it is not an entrance. Nor is an animation on a scroll's timeline (the phone
 * hand's card poses, engine/ui/cards/Hand.tsx): it runs for as long as it is up, moves only while the page scrolls, and so is at rest when the page is.
 * The smoke is waited on too (its layers are baked images that decode off the thread that paints and arrive after the page); `smoke: false` is for a page whose smoke is not to be waited for.
 *
 * `withoutSettling` is for the helper's own self-test alone (e2e/settled.spec.ts): the same wait with the `[data-kb-settling]` condition left out, to show that a page whose effect is still
 * making room is returned from early without it. No other spec passes it.
 */
export async function settled(page: Page, { loops = false, lift = true, smoke = true, withoutSettling = false }: { readonly loops?: boolean; readonly lift?: boolean; readonly smoke?: boolean; readonly withoutSettling?: boolean } = {}): Promise<void> {
  /* A story's moves first: what they open enters after them. */
  await storyMovesDone(page, { lift });
  if (smoke) await smokeDrawn(page);
  await page.waitForFunction(({ ignoreLoops, skipSettling }) => {
    const entering = (a: Animation) => a.playState !== 'finished' && a.playState !== 'idle' && a.playState !== 'paused'
      && a.timeline === document.timeline
      && !(ignoreLoops && a.effect?.getTiming().iterations === Infinity);
    if (document.getAnimations().some(entering)) return false;
    if (document.querySelector('[data-kb-exiting]')) return false;
    /* An effect that is still moving its post's layout or words says so on the post's content area (EffectProps.settling), and a measurement waits for it to say it is done. Below the Fold's unfold runs on motion values (inline height and rotateX, no Web Animation, no opacity) and says it the same way. */
    if (!skipSettling && document.querySelector('[data-kb-settling]')) return false;
    for (const el of document.querySelectorAll<HTMLElement>('[style]')) {
      /* An element that is not rendered (hidden, or in a hidden or undisplayed parent) shows nothing, whatever style its last exit left on it. */
      if (!el.checkVisibility()) continue;
      const o = el.style.opacity;
      if (o !== '' && Number(o) > 0 && Number(o) < 1) return false;
      if (el.style.filter.includes('blur(') && el.style.filter !== 'blur(0px)') return false;
    }
    return true;
  }, { ignoreLoops: loops, skipSettling: withoutSettling }, { timeout: 30_000 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/**
 * Waits for one post alone to settle: its content area (the locator's nearest `[data-kb-content-area]`) carries no `data-kb-settling`, then two settled frames. For a spec that must not
 * wait on the whole page, one with an effect elsewhere that moves for as long as it is up (a looping decoration, a body that never sleeps). It asks only what effects say through
 * `EffectProps.settling`; a post's entrance animation is `settled`'s to wait on, so a spec that needs both calls `settled` first where the page can rest. The mark exists only once an
 * effect has mounted and said busy, so the post's effect must be attached before this is called (a spec opens the story and waits for the post's own element first); called earlier it
 * returns at once, as `settled` does. A mark that never clears fails with an error naming the wait, not the test's timeout (`timeout`, in ms, is how long it waits, 30 s unless a spec has a reason to give a story more or less).
 */
export async function settledPost(page: Page, locator: Locator, { timeout = 30_000 }: { readonly timeout?: number } = {}): Promise<void> {
  const area = await locator.evaluateHandle((el) => {
    const found = el.closest('[data-kb-content-area]');
    if (!found) throw new Error('settledPost: the locator is not in a content area (an element with data-kb-content-area)');
    return found;
  });
  try {
    await page.waitForFunction((el) => !el.hasAttribute('data-kb-settling'), area, { timeout });
  } catch (error) {
    if (!(error instanceof Error && error.name === 'TimeoutError')) throw error;
    throw new Error(`settledPost: the post's content area still says data-kb-settling after ${timeout / 1000} s (${String(locator)})`, { cause: error });
  } finally {
    await area.dispose();
  }
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}

/**
 * Waits until no animation is running on anything inside a glass screen: its entrance (engine/ui/glass/enter.ts) is over, so every part is drawn and answers a pointer where it is. Narrower
 * than `settled`, which also waits on the smoke, the story's moves and every inline style; for a spec that reads a glass screen right after a move and needs only the screen at rest. An
 * animation that repeats forever is not an entrance and is not waited on. Passes at once where there is no glass screen.
 */
export async function screenAtRest(page: Page): Promise<void> {
  await page.waitForFunction(() => !document.getAnimations().some((a) => {
    const target = (a.effect as KeyframeEffect | null)?.target;
    return target instanceof Element && target.closest('.kb-glass-screen') !== null && a.playState !== 'finished' && a.playState !== 'idle' && a.timeline === document.timeline && a.effect?.getTiming().iterations !== Infinity;
  }), null, { timeout: 30_000 });
}
