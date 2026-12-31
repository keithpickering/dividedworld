import { expect, test, type Page } from '@playwright/test';
import { pageViolations } from './axe.ts';
import type { Fake } from '../engine/ui/data/fake.ts';
import type { Demo } from '../web/src/demo.ts';

/**
 * The code of conduct in place of a page (engine/ui/conduct/Accept.tsx) is met wherever the player is: on the glass after signing in, and
 * on the board's own page after a reload, or when the code has a new version. Every word of it is read on both, the acknowledgement's and
 * its refusal's with it, since nothing opens until the box is checked. The colors are the browser's to compute, so jsdom cannot hold this.
 */
test.use({ bypassCSP: true });

/** Opens a page as the demo's player, whose account has not accepted the current code. */
async function open(page: Page, path: string): Promise<void> {
  await page.addInitScript(() => {
    let demo: Demo | undefined;
    Object.defineProperty(globalThis, '__kbDemo', {
      configurable: true,
      get: () => demo,
      set: (value: Demo) => { demo = value; (globalThis as unknown as { __kbFake: Fake }).__kbFake.seed.unaccepted(value.me); },
    });
  });
  await page.goto(path);
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [where, path] of [['the board', '/'], ['the glass', '/settings']] as const) {
    test(`every word of it is legible on ${where}, ${scheme}, with the box's refusal standing`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await open(page, path);
      await page.getByRole('button', { name: 'I agree' }).click();
      await expect(page.getByRole('alert')).toHaveText('Check the box to say you are 18 or older; then agree.');
      await page.evaluate(() => document.fonts.ready);
      expect(await pageViolations(page, '.kb-conduct')).toEqual([]);
    });
  }
}
