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
