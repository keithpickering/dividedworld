/**
 * Acceptance: the front door's banner foot counts the scene's clear as the forum's does
 * (docs/plans/2026-12-11-front-door-masthead-plan.md, Task 1). Written from the plan's Spec before the code; laid in unchanged by the build.
 *
 * The front-door stories as e2e/front-door-banner.spec.ts opens them, with the tokens set on the root after `.kb-front-door` is visible.
 * The foot is `.kb-banner`'s bottom; the words are the bottoms of `.kb-banner .kb-logo` and `.kb-banner .kb-tagline` where drawn.
 */
import { expect, test, type Page } from '@playwright/test';

test.use({ reducedMotion: 'reduce', bypassCSP: true });

const DOOR = '/?fixture=boards&story=boards-00-front-door--front-door';
const DOOR_PHONE = '/?fixture=boards&story=boards-00-front-door--front-door-phone';

type Tokens = Readonly<Record<string, string>>;

/** Opens the story at a size, sets the tokens on the root, and measures the banner's foot and its words. */
async function measure(page: Page, url: string, size: { width: number; height: number }, tokens: Tokens) {
  await page.setViewportSize(size);
  await page.goto(url);
  await expect(page.locator('.kb-front-door')).toBeVisible();
  await page.evaluate((t) => { for (const [k, v] of Object.entries(t)) document.documentElement.style.setProperty(k, v); }, tokens);
  return page.evaluate(() => {
    const foot = document.querySelector('.kb-banner')!.getBoundingClientRect().bottom;
    const words = ['.kb-logo', '.kb-tagline'].flatMap((s) => {
      const e = document.querySelector(`.kb-banner ${s}`);
      const r = e?.getBoundingClientRect();
      return r && r.height > 0 ? [r.bottom] : [];
    });
    return { foot, words };
  });
}

const rows: ReadonlyArray<{ title: string; url: string; size: { width: number; height: number }; tokens: Tokens; lower: number; clear: number }> = [
  { title: '390: a scene clear of 44px lowers the foot by 44px', url: DOOR_PHONE, size: { width: 390, height: 844 }, tokens: { '--kb-banner-scene-clear': '44px' }, lower: 44, clear: 44 },
  { title: '320: a scene clear of 44px lowers the foot by 44px', url: DOOR_PHONE, size: { width: 320, height: 700 }, tokens: { '--kb-banner-scene-clear': '44px' }, lower: 44, clear: 44 },
  { title: '390: an art clear of 30px under a scene clear of 44px lowers the foot by 44px', url: DOOR_PHONE, size: { width: 390, height: 844 }, tokens: { '--kb-banner-art-clear': '30px', '--kb-banner-scene-clear': '44px' }, lower: 44, clear: 44 },
  { title: '[holds] 390: an art clear of 60px over a scene clear of 44px lowers the foot by 60px', url: DOOR_PHONE, size: { width: 390, height: 844 }, tokens: { '--kb-banner-art-clear': '60px', '--kb-banner-scene-clear': '44px' }, lower: 60, clear: 60 },
  { title: '[holds] 1440: a scene clear of 44px lowers the foot by 44px', url: DOOR, size: { width: 1440, height: 1000 }, tokens: { '--kb-banner-scene-clear': '44px' }, lower: 44, clear: 44 },
];

for (const row of rows) {
  test(row.title, async ({ page }) => {
    const plain = await measure(page, row.url, row.size, {});
    const cleared = await measure(page, row.url, row.size, row.tokens);
    expect(cleared.foot - plain.foot, 'the foot is lowered by the larger clear').toBeCloseTo(row.lower, 0);
    expect(Math.abs(cleared.foot - plain.foot - row.lower), 'within half a pixel').toBeLessThanOrEqual(0.5);
    expect(cleared.words.length, 'the words are drawn').toBeGreaterThan(0);
    for (const bottom of cleared.words) {
      expect(bottom, 'a word ends above the foot less its border less the larger clear').toBeLessThanOrEqual(cleared.foot - 1 - row.clear + 0.5);
    }
  });
}
