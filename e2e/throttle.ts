import type { Page } from '@playwright/test';

/**
 * CPU throttling for a run that stands in for a slower machine than this one (`KB_CPU_THROTTLE=4`: Chrome's throttling of the page's main thread through the devtools protocol, as e2e/shine.spec.ts
 * does it), so a spec that waited on a guess about time shows it here. A spec calls it from `test.beforeEach`; unset, or 1, it does nothing.
 */
export async function throttle(page: Page): Promise<void> {
  const rate = Number(process.env.KB_CPU_THROTTLE ?? 1);
  if (rate > 1) await (await page.context().newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate });
  /*
   * `KB_DELAY_CHUNKS=600`: each card's lazy effect and cover chunk (`assets/Effect-*.js`, `assets/Cover-*.js`, or the one `KB_DELAY_ONLY` names) arrives that many ms late, as it does on a loaded runner, so a spec that read the page
   * before an effect had said anything shows it. Unset, none.
   */
  const late = Number(process.env.KB_DELAY_CHUNKS ?? 0);
  if (late > 0) {
    await page.route(new RegExp(`/assets/(${process.env.KB_DELAY_ONLY ?? 'Effect|Cover'})-[^/]*\\.js$`, 'u'), async (route) => {
      await new Promise((done) => setTimeout(done, late));
      await route.continue();
    });
  }
}
