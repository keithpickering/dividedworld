import { expect, test } from '@playwright/test';
import { settled } from './settled.ts';

/**
 * A hold story is settled only once what it shows has drawn: the effect is lazy and the view is its child, so the view can come after the seed's
 * mark is let go, and an axe read that lands on its entrance reads text at the opacity it has reached (issue: the a11y story reads, under load). The
 * page is slowed by the browser itself (CPU throttling), so the late case is the same on every machine.
 */
for (const id of ['boards-08-hold--view', 'boards-08-hold--phone', 'boards-08-hold--long-post-scrolled', 'boards-08-hold--live-inked']) {
  test(`${id} is not settled until its view has drawn, on a slow CPU`, async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.goto(`/?fixture=boards&story=${id}`);
    await settled(page, { loops: true });
    const state = await page.evaluate(() => ({ view: document.querySelector('.kb-hold-view') !== null, running: document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).length }));
    expect(state).toEqual({ view: true, running: 0 });
  });
}

/*
 * The lift is the page's doing once the reader is quiet, and has a mark of its own (engine/ui/story-moves.ts): a reader who scrolls on holds it off, so a test that
 * stands in for that reader (e2e/hold.spec.ts's Whoops! ink) waits for the drawing alone (`settled(page, { lift: false })`), and a harness that does not say so waits for the
 * lift, which is what the cases above hold.
 */
test('a live story whose lift the reader holds off is drawn and not lifted: the drawing is not busy, the lift is marked, and `lift: false` settles', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 980 });
  await page.goto('/?fixture=boards&story=boards-08-hold--live-inked');
  await expect(page.locator('.kb-whoops-ink')).toBeVisible();
  await page.evaluate(() => { (window as unknown as { kbBusy: number }).kbBusy = window.setInterval(() => window.dispatchEvent(new WheelEvent('wheel')), 40); });
  await settled(page, { loops: true, lift: false });
  const state = await page.evaluate(() => ({
    busy: document.documentElement.hasAttribute('data-kb-story-busy'),
    lift: document.documentElement.hasAttribute('data-kb-story-lift'),
    view: document.querySelector('.kb-hold-view') !== null,
    held: document.querySelector('[data-kb-hold]') !== null,
  }));
  expect(state).toEqual({ busy: false, lift: true, view: false, held: true });
  /* The reader stops: the takeover fires, and the lift's mark goes with it, the view up. */
  await page.evaluate(() => window.clearInterval((window as unknown as { kbBusy: number }).kbBusy));
  await settled(page, { loops: true });
  expect(await page.evaluate(() => ({ lift: document.documentElement.hasAttribute('data-kb-story-lift'), view: document.querySelector('.kb-hold-view') !== null }))).toEqual({ lift: false, view: true });
});
