import type { Page } from '@playwright/test';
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
 * Waits until every smoke on the page has all its layers (`data-kb-drawn`, Smoke.tsx). The haze is drawn off the thread that paints (engine/ui/glass/field.ts)
 * and arrives after the page does, a second or more where the GL is the CPU's, and until it has the renderer's frames are slow (the GL shares the machine), its
 * layers mount and their images are fetched: a test with a window of its own (a 300ms load, a frame's wait, a request count, a layer's id) starts after it.
 */
export async function smokeDrawn(page: Page): Promise<void> {
  await page.waitForFunction(() => [...document.querySelectorAll('.kb-smoke-layers')].every((el) => el.hasAttribute('data-kb-drawn')), null, { timeout: 30_000 });
}

/**
 * Waits for the page's entrances to settle, and its smoke to be drawn, before a measurement reads it (glass polish plan, Task 14): a screen's head, panels and rows
 * enter by a stagger, an overlay by its mask, and a measurement taken mid-way reads a text at the opacity and place it has not yet reached.
 * Motion animates through the Web Animations API where it can and on requestAnimationFrame where it cannot, so the wait asks for both:
 * no running animation (`document.getAnimations()`), nothing held for its exit (`[data-kb-exiting]`), no inline opacity between
 * 0 and 1 and no inline blur on a rendered element (what the rAF path leaves while it runs; a hidden element, as the desktop hand drawer is in the phone layout, keeps its exit's style and shows nothing), no post still unfolding (`[data-kb-fold-moving]`), and then two settled frames.
 * A page with a decoration that loops for as long as it is up (Stick Around's armed ring) never has no running animation: it passes `{ loops: true }`,
 * and an animation that repeats forever is not waited on, since it is not an entrance. Nor is an animation on a scroll's timeline (the phone
 * hand's card poses, engine/ui/cards/Hand.tsx): it runs for as long as it is up, moves only while the page scrolls, and so is at rest when the page is.
 * The smoke is waited on too (its layers are drawn off the thread that paints and arrive after the page); `smoke: false` is for a page whose smoke cannot be drawn at all (no WebGL).
 */
export async function settled(page: Page, { loops = false, lift = true, smoke = true }: { readonly loops?: boolean; readonly lift?: boolean; readonly smoke?: boolean } = {}): Promise<void> {
  /* A story's moves first: what they open enters after them. */
  await storyMovesDone(page, { lift });
  if (smoke) await smokeDrawn(page);
  await page.waitForFunction((ignoreLoops) => {
    const entering = (a: Animation) => a.playState !== 'finished' && a.playState !== 'idle' && a.playState !== 'paused'
      && a.timeline === document.timeline
      && !(ignoreLoops && a.effect?.getTiming().iterations === Infinity);
    if (document.getAnimations().some(entering)) return false;
    if (document.querySelector('[data-kb-exiting]')) return false;
    /* Below the Fold's unfold runs on motion values (inline height and rotateX, no Web Animation, no opacity), and marks its article until it is done. */
    if (document.querySelector('[data-kb-fold-moving]')) return false;
    for (const el of document.querySelectorAll<HTMLElement>('[style]')) {
      /* An element that is not rendered (hidden, or in a hidden or undisplayed parent) shows nothing, whatever style its last exit left on it. */
      if (!el.checkVisibility()) continue;
      const o = el.style.opacity;
      if (o !== '' && Number(o) > 0 && Number(o) < 1) return false;
      if (el.style.filter.includes('blur(') && el.style.filter !== 'blur(0px)') return false;
    }
    return true;
  }, loops, { timeout: 30_000 });
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
}
